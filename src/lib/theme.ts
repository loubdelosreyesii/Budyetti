// Shared between the app and the static landing page (public/landing.html),
// which reads the same localStorage key so the choice follows the user.
export const themeStorageKey = "budyetti-theme";
export type ThemePreference = "system" | "light" | "dark";
export const themeOrder: ThemePreference[] = ["system", "light", "dark"];

/**
 * Runs before first paint (inlined in the root layout) so the page never flashes
 * the wrong theme. Sets `.dark` on <html> for the app's dark stylesheet,
 * data-theme for the chosen preference, and the native color-scheme.
 */
export const themeBootScript = `(function(){
  var k=${JSON.stringify(themeStorageKey)},d=document.documentElement,m=window.matchMedia("(prefers-color-scheme: dark)");
  function pref(){try{var v=localStorage.getItem(k);return v==="light"||v==="dark"?v:"system"}catch(e){return"system"}}
  function apply(){var p=pref(),dark=p==="dark"||(p==="system"&&m.matches);
    d.classList.toggle("dark",dark);d.dataset.theme=p;d.style.colorScheme=dark?"dark":"light";}
  apply();
  m.addEventListener("change",apply);
  window.addEventListener("storage",function(e){if(e.key===k)apply()});
  window.__budyettiApplyTheme=apply;
})();`;
