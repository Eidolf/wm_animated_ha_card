const assert = require("assert");
const fs = require("fs");
const path = require("path");

global.HTMLElement = class {};
global.customElements = { get: () => undefined, define: () => {} };
global.window = { customCards: [] };

const source = fs.readFileSync(path.join(__dirname, "../washing-machine-card.js"), "utf8");
const Card = new Function(source + "\nreturn WashingMachineCard;")();

function element() {
    const classes = new Set();
    return {
        classList: {
            add: (...names) => names.forEach((name) => classes.add(name)),
            remove: (...names) => names.forEach((name) => classes.delete(name)),
            toggle: (name, force) => {
                if (force === undefined ? !classes.has(name) : force) classes.add(name);
                else classes.delete(name);
            },
            contains: (name) => classes.has(name),
        },
        style: {},
        setAttribute() {},
        textContent: "",
        innerHTML: "",
    };
}

const card = new Card();
card.setConfig({
    mode: "home_connect",
    appliance_type: "washer",
    home_connect: { washer: {
        operation_state_entity: "sensor.operation",
        door_entity: "binary_sensor.door",
        idos1_level_entity: "sensor.idos",
        idos1_active_entity: "switch.idos",
    } },
});
const elements = new Map();
card._el = (id) => {
    if (id === "doorGroup" || id === "drumInterior") return null;
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
};
card._updateStatusIndicators = () => {};
const states = {
    "sensor.operation": { state: "Run" },
    "binary_sensor.door": { state: "on" },
    "sensor.idos": { state: "75" },
    "switch.idos": { state: "on" },
};
card._hass = { states };
card._updateHomeConnect();
assert(card._el("wrap").classList.contains("running"));
assert(card._el("wrap").classList.contains("door-open"));
assert(card._el("hcIdosPanel").innerHTML.includes("75%"));
assert(card._el("hcIdosPanel").innerHTML.includes('width="22.5"'));
const hero = card._el("hero");
hero.innerHTML = "existing animated SVG";

states["sensor.idos"].state = "40";
states["binary_sensor.door"].state = "closed";
card._updateHomeConnect();
assert(!card._el("wrap").classList.contains("door-open"));
assert(card._el("hcIdosPanel").innerHTML.includes("40%"));
assert.strictEqual(hero.innerHTML, "existing animated SVG");

states["sensor.idos"].state = "unavailable";
states["binary_sensor.door"].state = "unavailable";
card._updateHomeConnect();
assert(card._el("doorStatus").classList.contains("hidden"));
assert(card._el("hcIdosPanel").innerHTML.includes("—"));
assert(!card._el("hcIdosPanel").innerHTML.includes("NaN"));

states["sensor.idos"].state = "150";
assert(card._renderIDosPanel().includes("100%"));
assert(card._svgWasher("washer").includes('class="laundry"'));
assert(card._svgDishwasher("dishwasher").includes('class="hc-door-visual"'));

for (const lang of ["nl", "pt", "el"]) {
    card._config.language = lang;
    assert(card._t.badge_standby);
    assert(card._t.door_open);
    assert(card._t.programs.Cotton);
}

card.setConfig({
    status_entity: "sensor.cycle",
    power_entity: "sensor.power",
    standby_threshold: 1,
    remaining_entity: "sensor.remaining",
    running_states: ["Run"],
});
card._hass = { states: {
    "sensor.cycle": { state: "run" },
    "sensor.power": { state: "20" },
    "sensor.remaining": { state: "90", attributes: { unit_of_measurement: "s" } },
} };
assert.strictEqual(card._applianceState(), "running");
assert.strictEqual(card._remainingMinutes(), 1.5);
card._hass.states["sensor.power"].state = "2";
assert.strictEqual(card._applianceState(), "paused");
card._hass.states["sensor.cycle"].state = "off";
assert.strictEqual(card._applianceState(), "standby");
card._hass.states["sensor.power"].state = "0";
assert.strictEqual(card._applianceState(), "off");

console.log("Upstream integration and Home Connect graphics tests passed.");
