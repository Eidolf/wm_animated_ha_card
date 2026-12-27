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
assert(card._svgDishwasher("dishwasher").includes('class="hc-door-visual hc-dishwasher-door"'));
states["binary_sensor.door"].state = "locked";
assert.strictEqual(card._getDoorState(), "closed");
card._config.appliance_style = "siemens_steel";
assert(card._svgWasher("washer").includes("appliance-siemens_steel"));
assert(card._svgDishwasher("dishwasher").includes("appliance-siemens_steel"));
card._config.appliance_style = "classic";
assert(!card._svgWasher("washer").includes("appliance-siemens_steel"));

card._config.home_connect.washer.pause_entity = "button.pause";
card._config.home_connect.washer.stop_entity = "button.stop";
states["button.pause"] = { state: "unknown" };
states["button.stop"] = { state: "unavailable" };
card._updateHomeConnect();
assert(!card._el("hcPauseBtn").classList.contains("hidden"));
assert(card._el("hcStopBtn").classList.contains("hidden"));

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

for (const type of ["washer", "dryer", "dishwasher", "oven", "microwave"]) {
    for (const style of ["classic", "siemens_white", "siemens_steel", "siemens_3d"]) {
        card.setConfig({
            appliance_type: type,
            appliance_style: style,
            status_entity: "sensor.cycle",
            door_entity: "binary_sensor.door",
        });
        card._hass = { states: {
            "sensor.cycle": { state: "off" },
            "binary_sensor.door": { state: "on" },
        } };
        const markup = card._machineSvg();
        if (style !== "classic") assert(markup.includes(`appliance-${style}`));
        assert(markup.includes("hc-door-visual"), `${type}/${style} has an open-door illustration`);
        assert(markup.includes("-door-metal"), `${type}/${style} has a shaded door`);
        card._el("hero").innerHTML = "existing animated SVG";
        card._updateStandard();
        assert(card._el("wrap").classList.contains("door-open"), `${type} opens in standard mode`);
        card._hass.states["binary_sensor.door"].state = "unavailable";
        card._updateStandard();
        assert(!card._el("wrap").classList.contains("door-open"), `${type} hides an unknown door`);
        assert.strictEqual(card._el("hero").innerHTML, "existing animated SVG");

        card.setConfig({
            mode: "home_connect",
            appliance_type: type,
            appliance_style: style,
            home_connect: { [type]: {
                operation_state_entity: "sensor.cycle",
                door_entity: "binary_sensor.door",
            } },
        });
        card._hass.states["sensor.cycle"].state = "Ready";
        card._hass.states["binary_sensor.door"].state = "open";
        card._updateHomeConnect();
        assert(card._el("wrap").classList.contains("door-open"), `${type} opens in Home Connect mode`);
        card._hass.states["binary_sensor.door"].state = "locked";
        card._updateHomeConnect();
        assert(!card._el("wrap").classList.contains("door-open"), `${type} closes when locked`);

        card.setConfig({ appliance_type: type, appliance_style: style, status_entity: "sensor.cycle" });
        card._updateStandard();
        assert(!card._el("wrap").classList.contains("door-open"), `${type}/${style} hides its door without a sensor`);
    }
}

console.log("Upstream integration and Home Connect graphics tests passed.");
