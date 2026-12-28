"use client";

import { useEffect } from "react";

/** Applies body[data-presentation] on mount, removes it on unmount.
 *  Used by global.css to hide the nav and footer in presentation mode. */
export default function PresentationMount() {
  useEffect(() => {
    document.body.setAttribute("data-presentation", "");
    return () => {
      document.body.removeAttribute("data-presentation");
    };
  }, []);

  return null;
}
