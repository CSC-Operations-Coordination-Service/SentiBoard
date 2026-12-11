import { STORAGE_KEY } from "./consent";

export function matomoScript(url: string, siteId: string): string {
  const u = JSON.stringify(url);
  const id = JSON.stringify(siteId);
  const key = JSON.stringify(STORAGE_KEY);
  return (
    `var _paq=window._paq=window._paq||[];` +
    `_paq.push(['requireConsent']);` +
    `try{if(localStorage.getItem(${key})==='accepted')_paq.push(['rememberConsentGiven']);}catch(e){}` +
    `_paq.push(['trackPageView']);_paq.push(['enableLinkTracking']);` +
    `_paq.push(['setTrackerUrl',${u}+'matomo.php']);` +
    `_paq.push(['setSiteId',${id}]);` +
    `(function(){var d=document,g=d.createElement('script'),s=d.getElementsByTagName('script')[0];` +
    `g.async=true;g.src=${u}+'matomo.js';s.parentNode.insertBefore(g,s);})();`
  );
}
