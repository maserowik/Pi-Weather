import React, {
  useEffect,
  useContext,
  useState,
  useCallback,
  useRef,
} from "react";
import { Map, TileLayer, AttributionControl, Marker } from "react-leaflet";
import PropTypes from "prop-types";
import L from "leaflet";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";
import { AppContext } from "~/AppContext";
import { RADAR_SCHEME, RADAR_OPTIONS } from "~/services/radar";
import QuakeMarkers from "~/components/QuakeMarkers";
import TapConfirm from "~/components/TapConfirm";
import RadarTime from "~/components/RadarTime";

// Pi-friendly tiles: hold fewer off-screen tiles and load after a drag/zoom ends,
// not continuously during it (the Pi Zero 2 W has 512 MB of RAM)
const TILE_OPTIONS = {
  keepBuffer: 1,
  updateWhenIdle: true,
  updateWhenZooming: false,
};
import debounce from "debounce";
import axios from "axios";
import styles from "./styles.css";

// Leaflet 1.9.4 rounds the zoom when it places tiles, but not when a layer gets
// a new address (each radar animation frame). At an in-between zoom like 2.75
// the radar then asked for level 2.75; RainViewer sends level 2 pictures for
// that, which landed in the wrong place. Whole levels only, as everywhere else.
const clampZoom = L.GridLayer.prototype._clampZoom;
L.GridLayer.include({
  _clampZoom(z) {
    return clampZoom.call(this, Math.round(z));
  },
});

const MAP_VIEW_STORAGE_KEY = "mapView"; // remembered centre and zoom
const FIT_ZOOM_SNAP = 0.25; // zoom steps when fitting the chosen area to another window size

// home pin at 44% of Leaflet's 25 x 41, so it covers little of the radar
const HOME_ICON = L.icon({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
  iconSize: [11, 18],
  iconAnchor: [5, 18],
  shadowSize: [18, 18],
  shadowAnchor: [5, 18],
});

const RADAR_SLOT_MS = 10 * 60 * 1000;
const RADAR_SLOT_OFFSET_MS = 60 * 1000; // 1 minute after each round 10 minutes

/**
 * Milliseconds until the next radar check at :01, :11, :21, :31, :41 or :51.
 *
 * @param {number} now time in ms
 * @returns {number} always more than 0
 */
export function msToNextRadarSlot(now) {
  const base = now - RADAR_SLOT_OFFSET_MS;
  const next = (Math.floor(base / RADAR_SLOT_MS) + 1) * RADAR_SLOT_MS + RADAR_SLOT_OFFSET_MS;
  return next - now;
}

/**
 * Weather map
 *
 * @param {Object} props
 * @param {Number} props.zoom zoom level
 * @param {Boolean} [props.dark] dark mode
 * @returns {JSX.Element} Weather map
 */
const WeatherMap = ({ zoom, dark }) => {
  const MAP_CLICK_DEBOUNCE_TIME = 200; //ms
  const {
    setMapPosition,
    panToCoords,
    setPanToCoords,
    browserGeo,
    mapGeo,
    mapApiKey,
    getMapApiKey,
    markerIsVisible,
    animateWeatherMap,
    radarOpacity,
    earthquakes,
  } = useContext(AppContext);
  const mapRef = useRef();
  // the map is drawn only once home and the map key have come from the Pi
  const mapReady = !!(
    browserGeo &&
    hasVal(browserGeo.latitude) &&
    hasVal(browserGeo.longitude) &&
    zoom &&
    mapApiKey
  );

  // Remember the map's centre and zoom in the browser, so a reload or reboot
  // (including the nightly 3 AM reload) opens the map where it was left.
  const [savedView] = useState(() => {
    try {
      const v = JSON.parse(window.localStorage.getItem(MAP_VIEW_STORAGE_KEY));
      return v &&
        Number.isFinite(v.lat) &&
        Number.isFinite(v.lng) &&
        Number.isFinite(v.zoom)
        ? v
        : null;
    } catch (e) {
      return null;
    }
  });
  // The area on screen is remembered too (its corners and the window size),
  // so a different window size shows the same area, zoomed to fit: Kansas
  // stays Kansas in a smaller window. A fit made for a new window size is
  // not saved, so the chosen area never drifts.
  const areaRef = useRef(savedView && savedView.area ? savedView : null);
  // moves for 1.5 s after load or a window resize are the map adjusting
  // itself (resize, fit), not a choice, so they are not saved
  const quietUntilRef = useRef(Date.now() + 1500);
  const saveView = useCallback((e) => {
    if (Date.now() < quietUntilRef.current) return;
    try {
      const map = e.target;
      const c = map.getCenter();
      const b = map.getBounds();
      const v = {
        lat: c.lat,
        lng: c.lng,
        zoom: map.getZoom(),
        area: [
          [b.getSouth(), b.getWest()],
          [b.getNorth(), b.getEast()],
        ],
        w: window.innerWidth,
        h: window.innerHeight,
      };
      areaRef.current = v;
      window.localStorage.setItem(MAP_VIEW_STORAGE_KEY, JSON.stringify(v));
    } catch (err) {
      // storage unavailable: the view just isn't remembered
    }
  }, []);

  // In-between zoom: let tiles overlap by 1 px (styles.css) so no seams show.
  // Called on every zoom change of the map (the map is created after load).
  const markZoom = useCallback((e) => {
    const map = e.target;
    const fractional = Math.abs(map.getZoom() - Math.round(map.getZoom())) > 1e-6;
    map.getContainer().classList.toggle(styles["fractional-zoom"], fractional);
  }, []);

  // Show the remembered area when the window is not the size it was chosen
  // at: once the map is there and whenever the window is resized. At the same
  // size (always, on the kiosk) the saved centre and zoom are used as they are.
  useEffect(() => {
    if (!mapReady) return undefined;
    quietUntilRef.current = Date.now() + 1500; // the first fit is not a choice
    const fitArea = () => {
      const map = mapRef.current && mapRef.current.leafletElement;
      const v = areaRef.current;
      if (!map || !v) return;
      map.invalidateSize({ pan: false }); // the panel may have changed width
      if (v.w === window.innerWidth && v.h === window.innerHeight) {
        map.options.zoomSnap = 1; // back to whole steps (the kiosk always is)
        const c = map.getCenter();
        if (v.zoom === map.getZoom() && Math.abs(c.lat - v.lat) < 1e-6 && Math.abs(c.lng - v.lng) < 1e-6) {
          return; // already showing it: no need to draw the tiles again
        }
        map.setView([v.lat, v.lng], v.zoom, { animate: false });
        return;
      }
      // quarter steps for a close fit (whole steps could zoom out up to twice
      // as far); a little softer between steps, so only for another window size
      map.options.zoomSnap = FIT_ZOOM_SNAP;
      const bounds = L.latLngBounds(v.area);
      const zoom = map.getBoundsZoom(bounds); // the whole area fits
      const center = bounds.getCenter();
      const now = map.getCenter();
      if (zoom === map.getZoom() && Math.abs(now.lat - center.lat) < 1e-6 && Math.abs(now.lng - center.lng) < 1e-6) {
        return; // already showing it
      }
      map.setView(center, zoom, { animate: false });
    };
    let t = setTimeout(fitArea, 300); // after the first layout
    const onResize = () => {
      quietUntilRef.current = Date.now() + 1500;
      clearTimeout(t);
      t = setTimeout(fitArea, 300); // after the panel has resized
    };
    window.addEventListener("resize", onResize);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", onResize);
    };
  }, [mapReady]);

  // A tap only asks "Show weather here?"; the pin moves (and weather is
  // fetched) only after the check mark is tapped. Stops stray touches.
  const [pendingTap, setPendingTap] = useState(null);
  const mapClickHandler = useCallback(
    debounce((e) => {
      setPendingTap({ lat: e.latlng.lat, lng: e.latlng.lng });
    }, MAP_CLICK_DEBOUNCE_TIME),
    [],
  );
  const confirmTap = useCallback(() => {
    const tap = pendingTap;
    setPendingTap(null);
    if (tap) setMapPosition({ latitude: tap.lat, longitude: tap.lng });
  }, [pendingTap, setMapPosition]);
  const cancelTap = useCallback(() => setPendingTap(null), []);

  const [mapTimestamps, setMapTimestamps] = useState(null);
  const [mapTimestamp, setMapTimestamp] = useState(null);
  const [currentMapTimestampIdx, setCurrentMapTimestampIdx] = useState(0);

  // radar list: at page load, then on the clock at :01, :11, :21, :31, :41, :51
  // (RainViewer publishes each 10-minute image about 25-30 s after its stamp)
  const MAP_CYCLE_RATE = 1000; //ms
  const LATEST_HOLD_MS = 4000; // the newest frame stays up longer, so "now" is seen most

  const getMapApiKeyCallback = useCallback(
    () => getMapApiKey(),
    [getMapApiKey],
  );

  useEffect(() => {
    getMapApiKeyCallback().catch((err) => {
      console.log("err!", err);
    });

    const updateTimeStamps = () => {
      getMapTimestamps()
        .then((res) => {
          setMapTimestamps(res);
        })
        .catch((err) => {
          console.log("err", err);
        });
    };

    let radarTimer;
    const scheduleNext = () => {
      radarTimer = setTimeout(() => {
        updateTimeStamps();
        scheduleNext(); // worked out from the clock each time, so it never drifts
      }, msToNextRadarSlot(Date.now()));
    };
    updateTimeStamps(); //initial update
    scheduleNext();
    return () => {
      clearTimeout(radarTimer);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Pan the screen to a a specific location when `panToCoords` is updated with grid coordinates
  useEffect(() => {
    if (panToCoords && mapRef.current) {
      const { leafletElement } = mapRef.current;
      leafletElement.panTo([panToCoords.latitude, panToCoords.longitude]);
      setPanToCoords(null); //reset back to null so we can observe a change next time its fired for the same coords
    }
  }, [panToCoords, mapRef]); // eslint-disable-line react-hooks/exhaustive-deps

  const { latitude, longitude } = browserGeo || {};

  useEffect(() => {
    if (mapTimestamps) {
      setMapTimestamp(mapTimestamps[currentMapTimestampIdx]);
    }
  }, [currentMapTimestampIdx, mapTimestamps]);

  // cycle through weather maps when animated is enabled
  useEffect(() => {
    if (mapTimestamps) {
      if (animateWeatherMap) {
        const isLatest = currentMapTimestampIdx >= mapTimestamps.length - 1;
        const timer = setTimeout(
          () => setCurrentMapTimestampIdx(isLatest ? 0 : currentMapTimestampIdx + 1),
          isLatest ? LATEST_HOLD_MS : MAP_CYCLE_RATE,
        );
        return () => {
          clearTimeout(timer);
        };
      } else {
        setCurrentMapTimestampIdx(mapTimestamps.length - 1);
      }
    }
  }, [currentMapTimestampIdx, animateWeatherMap, mapTimestamps]);

  if (!mapReady) {
    return (
      <div className={`${styles.noMap} ${dark ? styles.dark : styles.light}`}>
        <div>Cannot retrieve map data.</div>
        <div>Did you enter an API key?</div>
      </div>
    );
  }
  const markerPosition = mapGeo ? [mapGeo.latitude, mapGeo.longitude] : null;

  // the radar time sits beside the map (not in the app-wide state), so a new
  // animation frame re-renders only the map and its label, not the whole page
  return (
    <>
      {mapTimestamp ? (
        <RadarTime
          time={mapTimestamp.time}
          latest={
            !!mapTimestamps &&
            currentMapTimestampIdx === mapTimestamps.length - 1
          }
          index={currentMapTimestampIdx}
          count={mapTimestamps ? mapTimestamps.length : 0}
        />
      ) : null}
      <Map
        ref={mapRef}
        center={
          savedView ? [savedView.lat, savedView.lng] : [latitude, longitude]
        }
        zoom={savedView ? savedView.zoom : zoom}
        onMoveend={saveView}
        onZoomend={markZoom}
        style={{ width: "100%", height: "100%" }}
        attributionControl={false}
        touchZoom={true}
        dragging={true}
        fadeAnimation={false}
        onClick={mapClickHandler}
      >
        <AttributionControl position={"bottomleft"} />
        <TileLayer
          attribution='© <a href="https://www.mapbox.com/feedback/">Mapbox</a>'
          url={`https://api.mapbox.com/styles/v1/mapbox/${
            dark ? "dark-v10" : "light-v10"
          }/tiles/{z}/{x}/{y}?access_token={apiKey}`}
          apiKey={mapApiKey}
          tileSize={512}
          zoomOffset={-1}
          {...TILE_OPTIONS}
        />
        {mapTimestamp ? (
          <TileLayer
            attribution='<a href="https://www.rainviewer.com/">RainViewer</a>'
            url={`https://tilecache.rainviewer.com${mapTimestamp.path}/512/{z}/{x}/{y}/${RADAR_SCHEME}/${RADAR_OPTIONS}.png`}
            opacity={radarOpacity}
            tileSize={512}
            zoomOffset={-1}
            maxNativeZoom={8}
            {...TILE_OPTIONS}
          />
        ) : null}
        {markerIsVisible && markerPosition ? (
          <Marker position={markerPosition} icon={HOME_ICON} opacity={0.65}></Marker>
        ) : null}
        <QuakeMarkers quakes={earthquakes} dark={dark} />
        {pendingTap ? (
          <TapConfirm
            latlng={pendingTap}
            onConfirm={confirmTap}
            onCancel={cancelTap}
          />
        ) : null}
      </Map>
    </>
  );
};

WeatherMap.propTypes = {
  zoom: PropTypes.number.isRequired,
  dark: PropTypes.bool,
};

/**
 * Determines if truthy, but returns true for 0
 *
 * @param {*} i
 * @returns {Boolean} If truthy or zero
 */
function hasVal(i) {
  return !!(i || i === 0);
}

/**
 * Get timestamps for weather map
 *
 * @returns {Promise} Promise of timestamps
 */
function getMapTimestamps() {
  return new Promise((resolve, reject) => {
    axios
      .get("https://api.rainviewer.com/public/weather-maps.json")
      .then((res) => {
        const frames = res.data.radar.past;
        resolve(frames);
      })
      .catch((err) => {
        reject(err);
      });
  });
}

export default WeatherMap;
