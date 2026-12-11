import React, { useEffect, useState, useContext } from "react";
import { AppContext } from "~/AppContext";
import { format } from "date-fns";
import styles from "./styles.css";
import SunRiseSet from "~/components/SunRiseSet";

/**
 * Displays time and date
 *
 * @returns {JSX.Element} Clock component
 */
const Clock = () => {
  const { clockTime } = useContext(AppContext);
  const [date, setDate] = useState(new Date().getTime());

  // tick just after each whole second, so the seconds never skip or repeat
  // (a plain 1 s interval drifts, and a busy Pi Zero makes it worse)
  useEffect(() => {
    let timer;
    const tick = () => {
      const now = Date.now();
      setDate(now);
      timer = setTimeout(tick, 1000 - (now % 1000) + 10);
    };
    tick();
    return () => {
      clearTimeout(timer);
    };
  }, []);

  const twelve = clockTime === "12";

  return (
    <div>
      <div className={styles.date}>
        {format(date, "cccc").toUpperCase()}{" "}
        {format(date, "LLLL").toUpperCase()} {format(date, "d")}
      </div>
      <div className={styles.time}>
        {format(date, twelve ? "h:mm" : "HH:mm")}
        <span className={styles.seconds}>{format(date, ":ss")}</span>
        {twelve ? ` ${format(date, "a")}` : null}
      </div>
      <div className={styles.sunRiseSetContainer}>
        <SunRiseSet/>
      </div>
    </div>
  );
};

export default Clock;
