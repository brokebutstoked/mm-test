// BRouter routing profiles. Lower costfactor = preferred way.
const ROAD = 'motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|unclassified|residential|living_street|service';

const OPEN = 'yes|permissive|designated';
// Most specific tag wins; mirrors classifyAccess / classifyBicycleAccess in route.mjs.
const MOTOR_CLOSED = `
  switch motorcycle=${OPEN}|destination false
  switch motorcycle=no|agricultural|private|permit true
  switch motor_vehicle=${OPEN}|destination false
  switch motor_vehicle=no|private|agricultural|emergency|permit|psv|hov true
  switch vehicle=${OPEN}|destination false
  switch vehicle=no|agricultural|private|psv|permit|military|emergency|hov true
  switch access=private|no|agricultural|customers|delivery|psv|hov|permit|military true
  highway=path|footway|cycleway|bridleway|pedestrian`;
const BICYCLE_CLOSED = `
  switch bicycle=${OPEN}|destination|dismount|mtb false
  switch bicycle=no|private|use_sidepath|permit true
  switch vehicle=${OPEN}|destination false
  switch vehicle=no|agricultural|private|psv|permit|military|emergency|hov true
  switch access=private|no|agricultural|customers|delivery|psv|hov|permit|military true
  highway=footway|pedestrian`;

// motorLegal: only ways open to motor vehicles. Otherwise: everything a pedelec may use.
// openTrails: the rider accepted the risk, so only ways explicitly closed to everyone stay excluded.
const TRAILS_CLOSED = 'or access=private|no|military vehicle=private|military';

// Unpaved surfaces as tagged in OpenStreetMap (only values the routing service knows).
const UNPAVED = 'unpaved|gravel|fine_gravel|compacted|dirt|ground|grass|sand';
const PAVED = 'asphalt|paved|concrete|paving_stones|sett|cobblestone';

// direct: shortest distance over every allowed way, whatever the surface.
// avoidPaved: the rider switched asphalt off. Tracks and unpaved roads become cheap and asphalt very expensive,
// so asphalt is only used where nothing else connects. avoidUnpaved: the same the other way round.
export function buildProfile({ direct, motorLegal, openTrails = false, avoidPaved = false, avoidUnpaved = false }) {
  const offroad = avoidPaved;
  const trackCost = offroad ? 'switch tracktype=grade1 1.5 0.85' : 1.6;
  const roadCost = offroad ? `switch surface=${UNPAVED} 0.9 1.7` : 1;
  const pathCost = openTrails ? 1.1 : 2.4;
  const footCost = openTrails ? 1.1 : 6;
  return `---context:global
assign processUnusedTags = true
assign validForCars = true
assign turnInstructionMode = 2
assign turnInstructionCatchingRange = 40
assign turnInstructionRoundabouts = true
assign downhillcost = 0
assign downhillcutoff = 1.5
assign uphillcost = ${direct ? 0 : 40}
assign uphillcutoff = 2.5

---context:way
assign turncost = ${direct ? 5 : 30}
assign initialcost = 0
assign isWrongWay = switch reversedirection=yes oneway=yes|true|1 oneway=-1
assign isClosed = ${openTrails ? TRAILS_CLOSED : motorLegal ? MOTOR_CLOSED : BICYCLE_CLOSED}
assign isForbidden = or highway=motorway|motorway_link|trunk|trunk_link|steps or isClosed isWrongWay
assign baseCost =
  switch highway=track ${trackCost}
  switch highway=path|bridleway ${pathCost}
  switch highway=cycleway 2
  switch highway=footway|pedestrian ${footCost}
  switch highway=primary|primary_link ${offroad ? 2.6 : 1.4}
  switch highway=secondary|secondary_link ${offroad ? 2 : 1}
  switch highway=service ${offroad ? `switch surface=${UNPAVED} 0.9 1.5` : 1.3}
  switch highway=${ROAD} ${roadCost}
  3
assign isUnpaved =
  switch surface=${PAVED} false
  switch surface=${UNPAVED} true
  switch highway=track switch tracktype=grade1 false true
  highway=path|bridleway
assign surfaceFactor = ${avoidPaved ? 'switch isUnpaved 1 4' : avoidUnpaved ? 'switch isUnpaved 5 1' : 1}
assign costfactor =
  switch isForbidden 10000 multiply surfaceFactor ${direct ? 1 : 'baseCost'}

---context:node
assign initialcost = 0
`;
}
