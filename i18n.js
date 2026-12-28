// Two languages. German is written in the code; English comes from this table.
// t('German text with {name}', { name }) returns the text in the chosen language.
const EN = {
  // start screen
  'Was möchtest du tun?': 'What would you like to do?',
  'Route planen, Reichweite prüfen, losfahren': 'Plan a route, check your range, ride',
  'Tempo anzeigen, Beschleunigung messen, Bikes vergleichen': 'Show speed, measure acceleration, compare bikes',
  'App aktualisieren': 'Update app',
  'Lokale Entwicklungsversion': 'Local development version',
  'Version vom {build}': 'Version of {build}',
  'Wird aktualisiert …': 'Updating …',
  'Keine Verbindung. Erneut versuchen': 'No connection. Try again',
  'Sprache': 'Language',
  'Zurück zum Start': 'Back to start',
  'Zurück zu MotoCheck': 'Back to MotoCheck',
  // map menu
  'Menü ein- oder ausklappen': 'Open or close the menu',
  'Tippe auf die Karte, um Punkte zu setzen. Die Werkzeuge liegen unten auf der Karte.': 'Tap the map to set points. The tools are at the bottom of the map.',
  'Akku jetzt': 'Battery now',
  'Letzten Punkt löschen': 'Delete last point',
  'Alle Punkte löschen': 'Delete all points',
  'Wanderwege und gesperrte Wege nutzen, auf eigenes Risiko': 'Use hiking trails and closed ways, at your own risk',
  'Distanz': 'Distance', 'Fahrzeit': 'Ride time', 'Anstieg': 'Ascent', 'Abstieg': 'Descent', 'Verbrauch': 'Consumption', 'Akku danach': 'Battery after',
  'Fahrt starten': 'Start ride', 'GPX exportieren': 'Export GPX',
  'Mein Bike': 'My bike', 'Fahrzeugart': 'Vehicle type', 'Vorlage': 'Preset', 'Eigene Werte': 'Custom values',
  'E-Moto (Kraftfahrzeug)': 'E-moto (motor vehicle)',
  'Pedelec (bis 25 km/h, max. 250 W Dauerleistung)': 'Pedelec (up to 25 km/h, max. 250 W continuous)',
  'Leichtes E-Moto (Beispiel)': 'Light e-moto (example)', 'Starkes E-Moto (Beispiel)': 'Powerful e-moto (example)', 'Pedelec / E-MTB 25 km/h (Beispiel)': 'Pedelec / e-MTB 25 km/h (example)',
  'Spannung (V)': 'Voltage (V)', 'Akku (Ah)': 'Battery (Ah)', 'Motor Spitze (W)': 'Motor peak (W)', 'Controller (A)': 'Controller (A)', 'Bike (kg)': 'Bike (kg)',
  'Fahrer + Gepäck (kg)': 'Rider + luggage (kg)', 'Reisetempo (km/h)': 'Cruising speed (km/h)', 'Eigenes Treten (W)': 'Own pedalling (W)',
  'Asphalt/befestigt': 'Asphalt/paved', 'Feld-/Schotterweg': 'Track/gravel', 'Pfad': 'Trail', 'Unbekannt': 'Unknown',
  'Topo (zeigt Feldwege)': 'Topo (shows tracks)', 'Satellit': 'Satellite', 'Straßenkarte': 'Street map',
  'Höhenprofil der Route': 'Elevation profile of the route',
  'Pedelec: Feldwege frei': 'Pedelec: tracks allowed',
  'Wanderwege und gesperrte Wege aktiv': 'Hiking trails and closed ways active',
  'Wanderwege und gesperrte Wege werden gemieden': 'Hiking trails and closed ways are avoided',
  'Die Route nutzt auch Wege, die für Kraftfahrzeuge gesperrt sind. Wege mit Fahrradverbot bleiben ausgeschlossen. Beachte die Schilder vor Ort.': 'The route also uses ways closed to motor vehicles. Ways closed to bicycles stay excluded. Follow the signs on site.',
  'Die Route nutzt auch Wanderwege und für Kfz gesperrte Wege (gestrichelt markiert). Was erlaubt ist, hängt vom Land und den Schildern vor Ort ab. Wo es verboten ist, drohen Bußgeld und Probleme mit der Versicherung.': 'The route also uses hiking trails and ways closed to motor vehicles (dashed). What is allowed depends on the country and the signs on site. Where it is forbidden you risk fines and trouble with your insurance.',
  'Viele Wander-, Feld- und Waldwege sind nur für Fußgänger, Pedelecs und Fahrräder gedacht. Für dein E-Moto lässt die Route sie deshalb aus. Wenn ein Weg bei dir erlaubt ist, kannst du ihn hier freischalten.': 'Many hiking, field and forest ways are meant only for walkers, pedelecs and bicycles. The route leaves them out for your e-moto. If a way is allowed where you ride, you can enable it here.',
  'Ziehen zum Verschieben, Rechtsklick zum Löschen': 'Drag to move, right-click to delete',
  '🔒 Strecke sichern': '🔒 Lock route',
  '✎ Wieder bearbeiten': '✎ Edit again',
  'Du kannst die Strecke wieder ändern.': 'You can change the route again.',
  'Start (Punkt 1)': 'Start (point 1)',
  'Ziel (Punkt {n})': 'Destination (point {n})',
  'Punkt {n}': 'Point {n}',
  'Bis Punkt {n}: wieder dem Weg folgen': 'To point {n}: follow the ways again',
  'Bis Punkt {n}: Luftlinie': 'To point {n}: straight line',
  'Punkt löschen': 'Delete point',
  'Suche Wege ohne Asphalt … das dauert bis zu 30 Sekunden.': 'Looking for ways without asphalt … this takes up to 30 seconds.',
  'Ganz ohne Schotter geht es hier nicht. Die Route nutzt ihn nur, wo es sein muss ({km} km).': 'There is no way here entirely without gravel. The route only uses it where it must ({km} km).',
  'Ganz ohne Asphalt geht es hier nicht. Die Route nutzt ihn nur, wo es sein muss ({km} km).': 'There is no way here entirely without asphalt. The route only uses it where it must ({km} km).',
  'Suche Wege ohne Schotter … das dauert bis zu 30 Sekunden.': 'Looking for ways without gravel … this takes up to 30 seconds.',
  ' Mit beiden Wegarten an geht es schnell.': ' With both kinds of way on it is fast.',
  'Eine Wegart muss bleiben. Die andere ist wieder an.': 'One kind of way has to stay. The other one is back on.',
  'Ohne Asphalt sucht ein langsamerer Dienst nach Feld- und Schotterwegen.': 'Without asphalt, a slower service looks for tracks and gravel roads.',
  'Ohne Schotter sucht ein langsamerer Dienst nach Asphaltstraßen.': 'Without gravel, a slower service looks for paved roads.',
  '„Asphalt“ und „Schotter“ unten auf der Karte: antippen, um die Wegart abzuwählen. Dann dauert die Suche länger.': '"Asphalt" and "Gravel" at the bottom of the map: tap to leave that kind of way out. The search then takes longer.',
  'Asphalt': 'Asphalt',
  'Schotter': 'Gravel',
  'Ziehen zum Verschieben, antippen für mehr': 'Drag to move, tap for more',
  'Umweg über diesen Punkt': 'Detour via this point',
  'Als neues Ziel anhängen': 'Add as new destination',
  'Punkt setzen': 'Set point',
  'Neuer Punkt gesetzt. Zieh ihn auf den Weg, den du fahren willst.': 'New point set. Drag it onto the way you want to ride.',
  'Ein Punkt liegt zu weit weg von jedem Weg. Setz ihn näher an einen Weg oder verbinde ihn direkt.': 'A point is too far from any way. Move it closer to a way or connect it directly.',
  'Die Punkte liegen zu weit auseinander. Setz Zwischenpunkte.': 'The points are too far apart. Add points in between.',
  'Linie antippen: neuer Punkt an dieser Stelle': 'Tap the line: new point at that spot',
  'Punkt ziehen: Strecke auf einen anderen Weg legen': 'Drag a point: move the route onto another way',
  'Punkt antippen: löschen oder Luftlinie': 'Tap a point: delete it or use a straight line',
  'Setze einen weiteren Punkt.': 'Set another point.',
  'Route wird berechnet …': 'Calculating route …',
  'Keine Verbindung zum Routing-Dienst.': 'No connection to the routing service.',
  ' Eventuell gibt es hier keine für E-Motos erlaubte Verbindung.': ' There may be no connection here that is open to e-motos.',
  'Das Routing-Profil wurde abgelehnt.': 'The routing profile was rejected.',
  'Route nicht möglich. Liegen alle Punkte nahe an einem verbundenen Weg?': 'No route possible. Are all points close to a connected way?',
  'Der Routing-Dienst antwortet gerade nicht.': 'The routing service is not responding right now.',
  'Zwischen Punkt {a} und {b} kennt die Karte keine direkte Verbindung: {air} Luftlinie, aber {route} Route.': 'The map knows no direct link between point {a} and {b}: {air} as the crow flies, but {route} by route.',
  'Punkt {a} liegt {d} neben dem nächsten Weg der Karte. Die Route erreicht ihn deshalb nicht.': 'Point {a} is {d} away from the nearest mapped way, so the route does not reach it.',
  'Punkt {a} und {b} sind von Hand verbunden (Luftlinie oder gezeichnet). Ob dort wirklich ein Weg ist, weiß die Karte nicht.': 'Points {a} and {b} are joined by hand (straight or drawn). The map does not know whether there really is a way.',
  'Punkt {a} bis {b} sind von Hand verbunden (Luftlinie oder gezeichnet). Ob dort wirklich ein Weg ist, weiß die Karte nicht.': 'Points {a} to {b} are joined by hand (straight or drawn). The map does not know whether there really is a way.',
  'Direkt verbinden (Luftlinie)': 'Join directly (straight line)',
  'Wieder dem Wegenetz folgen': 'Follow mapped ways again',
  'Nicht machbar: {m} m zu steil für diesen Motor (ab km {km})': 'Not possible: {m} m too steep for this motor (from km {km})',
  'Akku reicht nicht: ca. {km} km Reichweite bei {soc} % Akku': 'Battery will not last: about {km} km range at {soc} % battery',
  'Knapp: Bei Kälte oder Matsch reicht der Akku evtl. nicht': 'Tight: in cold or mud the battery may not last',
  'Machbar, auch mit 25 % Mehrverbrauch': 'Possible, even with 25 % higher consumption',
  'Zufahrt prüfen: {km} km sind auch für Fahrräder eingeschränkt.': 'Check access: {km} km are restricted for bicycles too.',
  'Vor Ort prüfen: {closed} km sind ausdrücklich für Kfz gesperrt, {trail} km sind Wanderwege ohne Eintrag, bei {open} km ist es unklar.': 'Check on site: {closed} km are explicitly closed to motor vehicles, {trail} km are hiking trails without an entry, {open} km are unclear.',
  'Schilder beachten: Bei {km} km ist nicht eingetragen, ob E-Motos erlaubt sind.': 'Watch the signs: for {km} km the map does not say whether e-motos are allowed.',
  'Maximal {n} Punkte.': 'At most {n} points.',
  'Alle {n} Punkte und die Route löschen?': 'Delete all {n} points and the route?',
  'Freihand: Tippen setzt eine gerade Linie. Halten und ziehen zeichnet den Weg nach.': 'Freehand: a tap sets a straight line. Hold and drag to trace the way.',
  'Strecke bearbeiten': 'Edit route', '✎ Bearbeiten': '✎ Edit',
  'Strecke ist fertig und gegen Verstellen gesichert. Zum Ändern „Strecke bearbeiten“ aufklappen.': 'The route is finished and protected against changes. Open "Edit route" to change it.',
  'Strecke ist gesichert. Tippe auf „✎ Bearbeiten“, um sie zu ändern.': 'The route is protected. Tap "✎ Edit" to change it.',
  // tools on the map
  '↶ Punkt': '↶ Point', 'Freihand': 'Freehand', 'Direkt': 'Direct', 'Orte': 'Places', 'POIs': 'POIs', '+ Spot': '+ Spot', 'Abbrechen': 'Cancel',
  'Werkzeuge für die Karte': 'Map tools',
  '⭐ Meine Spots': '⭐ My spots',
  'Cafés & Restaurants': 'Cafés & restaurants', 'Tankstellen': 'Fuel stations', 'Ladestationen': 'Charging stations', 'Supermärkte': 'Supermarkets', 'Aussichtspunkte': 'Viewpoints',
  'Café': 'Café', 'Restaurant': 'Restaurant', 'Imbiss': 'Fast food', 'Kneipe': 'Pub', 'Bar': 'Bar', 'Tankstelle': 'Fuel station', 'Ladestation': 'Charging station',
  'Supermarkt': 'Supermarket', 'Kleiner Laden': 'Convenience store', 'Aussichtspunkt': 'Viewpoint', 'Ort': 'Place',
  'Hillclimb': 'Hillclimb', 'Aussicht': 'View', 'Strecke': 'Track', 'Treffpunkt': 'Meeting point', 'Achtung': 'Caution', 'Sonstiges': 'Other',
  'Geöffnet: {hours}': 'Open: {hours}',
  'Als Routenpunkt setzen': 'Set as route point',
  'Zoome näher heran, um Orte zu sehen.': 'Zoom in to see places.',
  'Orte werden geladen …': 'Loading places …',
  'Sehr viele Orte hier. Zoome näher heran, um alle zu sehen.': 'A lot of places here. Zoom in to see them all.',
  'Keine passenden Orte in diesem Ausschnitt eingetragen.': 'No matching places mapped in this area.',
  'Die Orte konnten gerade nicht geladen werden. Verschiebe die Karte, um es erneut zu versuchen.': 'The places could not be loaded right now. Move the map to try again.',
  'MotoMaps Spot: {name}': 'MotoMaps spot: {name}',
  'Link zum Spot kopiert.': 'Link to the spot copied.', 'Link zum Spot:': 'Link to the spot:',
  'Name des Spots': 'Name of the spot', 'Art des Spots': 'Type of spot',
  'Speichern': 'Save', 'Teilen': 'Share', 'Spot löschen': 'Delete spot', 'Mein Spot': 'My spot',
  'Spot „{name}“ löschen?': 'Delete spot "{name}"?',
  'Maximal {n} Spots.': 'At most {n} spots.',
  'Tempo über die Zeit': 'Speed over time',
  'Wege': 'Ways', 'Wege: {state}': 'Ways: {state}', 'Feldwege frei': 'farm tracks allowed', 'auch Wanderwege, eigenes Risiko': 'trails too, own risk', 'nur erlaubte': 'legal only',
  'Der Routing-Dienst ist gerade überlastet. Versuch es gleich noch einmal.': 'The routing service is overloaded right now. Try again in a moment.',
  'Gib oben ein Ziel ein oder tippe auf die Karte, um Punkte zu setzen.': 'Enter a destination above or tap the map to set points.',
  '· gesichert': '· locked', 'Höhe, Belag und Verbrauch': 'Elevation, surface and consumption',
  'Ort oder Adresse suchen': 'Search place or address', 'Suche leeren': 'Clear search',
  'Koordinaten': 'Coordinates', 'Suche …': 'Searching …',
  'Nichts gefunden. Versuch es mit Ort und Straße.': 'Nothing found. Try town and street.',
  'Suche gerade nicht erreichbar. Drück Enter, um es erneut zu versuchen.': 'Search not reachable right now. Press Enter to try again.',
  'Die Suche ist gerade nicht erreichbar. Prüfe die Verbindung.': 'Search is not reachable right now. Check the connection.',
  'Route von meinem Standort': 'Route from my location', 'Hier starten': 'Start here',
  'Als Ziel anhängen': 'Add as destination', 'Als Zwischenstopp einfügen': 'Insert as stop', 'Als Start setzen': 'Set as start',
  'Mein Standort': 'My location', 'Suche deinen Standort …': 'Finding your location …', 'Standort gerade nicht verfügbar.': 'Location not available right now.',
  '◎ Neu zentrieren': '◎ Re-centre',
  'Fahrt fortsetzen': 'Continue ride', 'Ganze Strecke wieder zeigen': 'Show the whole route again',
  '{done} km sind gefahren. Distanz, Fahrzeit und Akku gelten für die restlichen {left} km.': '{done} km ridden. Distance, riding time and battery apply to the remaining {left} km.',
  'Strecke teilen': 'Share route', 'Geteilte Strecke öffnen': 'Open shared route',
  'MotoMaps Strecke': 'MotoMaps route',
  'MotoMaps Strecke: {km} km, ca. {time} Fahrzeit': 'MotoMaps route: {km} km, about {time} riding time',
  'Link zur Strecke kopiert. Füge ihn in eine Nachricht ein.': 'Link to the route copied. Paste it into a message.',
  'Link zur Strecke:': 'Link to the route:',
  'In diesem Link steckt keine lesbare Strecke.': 'This link does not contain a readable route.',
  'Geteilte Strecke öffnen? Deine jetzige Strecke mit {n} Punkten wird ersetzt.': 'Open the shared route? Your current route with {n} points will be replaced.',
  'Füge hier den Link ein, den du bekommen hast:': 'Paste the link you received here:',
  'Tippe auf die Karte, wo dein Spot liegen soll.': 'Tap the map where your spot should be.',
  'Spot „{name}“ ({type}) zu deiner Karte hinzufügen?': 'Add spot "{name}" ({type}) to your map?',
  // guidance
  'Näher heran': 'Zoom in', 'Weiter weg': 'Zoom out', 'Auto': 'Auto',
  'Suche GPS …': 'Searching for GPS …',
  'Noch': 'Left', 'Tempo': 'Speed', 'Akku nötig': 'Battery needed', 'Beenden': 'End',
  'Ansagen: an': 'Voice: on', 'Ansagen: aus': 'Voice: off', 'Ansagen sind an.': 'Voice guidance is on.',
  'Navigation gestartet.': 'Navigation started.',
  'Ziel erreicht': 'Destination reached', 'Du hast dein Ziel erreicht.': 'You have reached your destination.',
  'Der Route bis zum Ziel folgen': 'Follow the route to the destination',
  'Du bist abseits der Route.': 'You are off the route.',
  'Abseits der Route: {m} m': 'Off the route: {m} m',
  'GPS-Genauigkeit ca. {m} m · © OpenStreetMap': 'GPS accuracy about {m} m · © OpenStreetMap',
  'GPS ist blockiert. Erlaube den Standort für diese Seite in den Einstellungen.': 'GPS is blocked. Allow location for this page in your settings.',
  'Kein GPS-Signal. Die Route bleibt sichtbar.': 'No GPS signal. The route stays visible.',
  'Dieses Gerät bietet kein GPS im Browser.': 'This device offers no GPS in the browser.',
  'Fahrt beendet: {km} km in {time}': 'Ride ended: {km} km in {time}',
  'Jetzt {text}.': 'Now {text}.', 'In {dist} {text}.': 'In {dist}, {text}.',
  '{n} Metern': '{n} metres', '{a} Komma {b} Kilometern': '{a} point {b} kilometres',
  'Links': 'left', 'Leicht links': 'slightly left', 'Scharf links': 'sharp left', 'Rechts': 'right', 'Leicht rechts': 'slightly right', 'Scharf rechts': 'sharp right',
  '{dir} abbiegen': 'Turn {dir}', '{dir} auf {onto} abbiegen': 'Turn {dir} onto {onto}',
  'Links halten': 'Keep left', 'Rechts halten': 'Keep right', 'Bitte wenden': 'Please make a U-turn',
  'die Asphaltstraße': 'the paved road', 'die Schotterpiste': 'the dirt road', 'den Feldweg': 'the farm track', 'den Pfad': 'the trail',
  'Im Kreisverkehr die {nth} Ausfahrt nehmen': 'At the roundabout, take the {nth} exit', 'Dem Kreisverkehr folgen': 'Follow the roundabout',
  'erste': 'first', 'zweite': 'second', 'dritte': 'third', 'vierte': 'fourth', 'fünfte': 'fifth', 'sechste': 'sixth', 'siebte': 'seventh', 'achte': 'eighth',
  // MotoCheck
  'Einheit': 'Unit',
  'Messung starten': 'Start measuring', 'Stopp': 'Stop', 'Neue Messung': 'New measurement',
  'Titel, z. B. Name des Bikes': 'Title, e.g. name of the bike', 'Titel für diesen Lauf': 'Title for this run',
  'Gespeicherte Läufe vergleichen': 'Compare saved runs',
  'Handy-GPS liefert etwa einen Messwert pro Sekunde. Rechne mit ±0,3 bis 0,5 s pro Zeit. Für einen fairen Vergleich: gleiche Strecke, freier Himmel, mehrere Läufe.': 'Phone GPS delivers about one reading per second. Expect ±0.3 to 0.5 s per time. For a fair comparison: same stretch, open sky, several runs.',
  'Meine Läufe': 'My runs', 'Vergleich nach': 'Compare by', 'Beschleunigung': 'Acceleration',
  'Noch keine Läufe gespeichert. Nach einer Messung kannst du sie mit Titel ablegen und hier vergleichen.': 'No runs saved yet. After a measurement you can store it with a title and compare it here.',
  'Grün ist der beste Wert. Tippe auf einen Lauf für alle Werte.': 'Green is the best value. Tap a run for all values.',
  ' · ungenau, Messung unzuverlässig': ' · inaccurate, measurement unreliable', ' · Tempo aus Position geschätzt': ' · speed estimated from position',
  'Kein GPS-Signal. Geh ins Freie und warte kurz.': 'No GPS signal. Go outside and wait a moment.',
  'Geschwindigkeit': 'Speed', 'Höchsttempo': 'Top speed', 'Dauer': 'Duration',
  'Warte auf GPS …': 'Waiting for GPS …',
  'Bereit. Die Zeit startet, sobald du losfährst.': 'Ready. The clock starts as soon as you set off.',
  'Bitte anhalten. Die Messung startet aus dem Stand.': 'Please stop. The measurement starts from standstill.',
  'Messung läuft. Endet automatisch, wenn du wieder stehst.': 'Measuring. Ends automatically when you stop again.',
  'Messung beendet.': 'Measurement finished.', 'Messung beendet, aber kein Messwert erreicht.': 'Measurement finished, but no value was reached.',
  'Anhalten, „Messung starten“ tippen, dann losfahren.': 'Stop, tap "Start measuring", then set off.',
  '{n} von {n} Plätzen belegt. Lösche zuerst einen Lauf.': '{n} of {n} slots used. Delete a run first.',
  'Zeit bis': 'Time to', 'Diesen Lauf löschen': 'Delete this run', 'Lauf „{title}“ löschen?': 'Delete run "{title}"?', 'Lauf {date}': 'Run {date}',
  'Max. {unit}': 'Max {unit}',
};

function detect() {
  try { const saved = localStorage.getItem('motomaps.lang'); if (saved === 'de' || saved === 'en') return saved; } catch { /* no storage */ }
  // Without a choice: German for German devices, English for everyone else.
  // (Outside a browser, as in the tests, it is always German.)
  return typeof document === 'undefined' || /^de\b/i.test(navigator.language || 'de') ? 'de' : 'en';
}
export let lang = detect();
export const locale = () => (lang === 'en' ? 'en-GB' : 'de-DE');
export const hasEnglish = (de) => Object.hasOwn(EN, de);

export function t(de, vars) {
  let text = lang === 'en' && Object.hasOwn(EN, de) ? EN[de] : de;
  if (vars) for (const [k, v] of Object.entries(vars)) text = text.replaceAll(`{${k}}`, v);
  return text;
}
// Decimal numbers follow the language: 4,6 in German, 4.6 in English.
export const dec = (n, digits = 1) => (lang === 'en' ? n.toFixed(digits) : n.toFixed(digits).replace('.', ','));

// The page markup is written in German. In English, swap every text and label that has a translation.
export function translatePage(root) {
  root.documentElement.lang = lang;
  if (lang !== 'en') return;
  const walker = root.createTreeWalker(root.body, 4);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.nodeValue.trim();
    if (text && Object.hasOwn(EN, text)) n.nodeValue = n.nodeValue.replace(text, EN[text]);
  }
  for (const el of root.querySelectorAll('[aria-label], [placeholder], [title]')) {
    for (const a of ['aria-label', 'placeholder', 'title']) {
      const v = el.getAttribute(a);
      if (v && Object.hasOwn(EN, v)) el.setAttribute(a, EN[v]);
    }
  }
}
export function setLang(next) {
  try { localStorage.setItem('motomaps.lang', next === 'en' ? 'en' : 'de'); } catch { /* stays for this visit only */ }
  lang = next === 'en' ? 'en' : 'de';
}
if (typeof document !== 'undefined') translatePage(document);
