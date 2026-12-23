// first, so the app's own styles come after them (served from the Pi, not a CDN)
import "!style-loader!css-loader!leaflet/dist/leaflet.css";
import "!style-loader!css-loader!@fontsource/rubik/latin-300.css";
import "!style-loader!css-loader!@fontsource/rubik/latin-500.css"; // big temperature
import React from "react";
import ReactDOM from "react-dom";
import App from "~/components/App";
import { AppContextProvider } from "~/AppContext";
import "~/styles";

ReactDOM.render(
  <AppContextProvider>
    <App />
  </AppContextProvider>,
  document.getElementById("root")
);
