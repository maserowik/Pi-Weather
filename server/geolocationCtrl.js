const axios = require("axios");

/**
 * Gets coordinates from an external API
 *
 */
function getCoords(req, res) {
  axios
    .get("https://ipapi.co/json/", { timeout: 20000 })
    .then((result) => {
      return res.status(result.status).json(result.data).end();
    })
    .catch((err) => {
      return res.status(500).json(err).end();
    });
}

module.exports = {
  getCoords,
};
