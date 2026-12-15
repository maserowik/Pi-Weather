import React, { useEffect, useState, useContext } from "react";
import { AppContext } from "~/AppContext";
import { InlineIcon } from "@iconify/react";
import reverseGeocode from "~/services/reverseGeocode";
import locationIcon from "@iconify/icons-gridicons/location";
import StaleNote from "~/components/StaleNote";
import styles from "./styles.css";

const NAME_RETRY_FIRST_MS = 2 * 60 * 1000;
const NAME_RETRY_MS = 10 * 60 * 1000;

/**
 * Map location
 *
 * @returns {JSX.Element} Location name
 */
const LocationName = () => {
  const { mapGeo, reverseGeoApiKey } = useContext(AppContext);
  const [name, setName] = useState(null);

  // If the lookup fails (e.g. a slow minute right after a restart), show the
  // coordinates and try again: after 2 min, then every 10 min until it works
  useEffect(() => {
    let timer = null;
    let alive = true;
    if (mapGeo && reverseGeoApiKey) {
      const { latitude: lat, longitude: lon } = mapGeo;
      let tries = 0;
      const attempt = () => {
        reverseGeocode({ lat, lon })
          .then((res) => {
            if (alive) setName(getName(res));
          })
          .catch((err) => {
            if (!alive) return;
            if (tries === 0) setName(`${lat}, ${lon}`); // later failures: keep it
            tries += 1;
            timer = setTimeout(attempt, tries === 1 ? NAME_RETRY_FIRST_MS : NAME_RETRY_MS);
            console.log("place name lookup failed, trying again", err);
          });
      };
      attempt();
    } else if (mapGeo && !reverseGeoApiKey) {
      const { latitude: lat, longitude: lon } = mapGeo;
      setName(`${lat}, ${lon}`);
    }
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [mapGeo, reverseGeoApiKey]);

  return (
    <div className={`${styles.container}`}>
      {name ? (
        <div className={styles.name}>
          <InlineIcon icon={locationIcon} /> {name}
        </div>
      ) : null}
      <StaleNote />
    </div>
  );
};

/**
 * Parses name data from results
 *
 * @param {Object} res
 * @returns {String} Display name
 */
const getName = (res) => {
  // eslint-disable-next-line babel/camelcase
  const { city, country, state, country_code, county, region } = res.address;
  // eslint-disable-next-line babel/camelcase
  if (country_code === "us") {
    if (city) {
      return `${city}, ${state}`;
    } else if (county) {
      return `${county}, ${state}`;
    } else if (state) {
      return `${state}`;
    } else {
      return `${country}`;
    }
  } else {
    if (city) {
      return `${city}, ${country}`;
    } else {
      return `${
        county
          ? `${county}, `
          : region
          ? `${region}, `
          : state
          ? `${state}, `
          : ""
      }${country}`;
    }
  }
};

export default LocationName;
