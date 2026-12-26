const assert = require("assert");
const fs = require("fs");
const path = require("path");

global.HTMLElement = class {};
global.customElements = { get: () => undefined, define: () => {} };
global.window = { customCards: [], confirm: () => true };

const source = fs.readFileSync(path.join(__dirname, "../washing-machine-card.js"), "utf8");
const Card = new Function(source + "\nreturn WashingMachineCard;")();

class Element {
    constructor() {
        this.handlers = {};
        this.dataset = {};
        this.disabled = false;
        this.textContent = "";
        const classes = new Set();
        this.classList = {
            add: (name) => classes.add(name),
            remove: (name) => classes.delete(name),
            toggle: (name, force) => force ? classes.add(name) : classes.delete(name),
            contains: (name) => classes.has(name),
        };
    }
    addEventListener(name, handler) { this.handlers[name] = handler; }
    click() { return this.handlers.click?.({ currentTarget: this }); }
}

class Dialog extends Element {
    constructor() {
        super();
        this.elements = {
            "#closeHcDialog": new Element(),
            "#startProgramBtn": new Element(),
            "#hcDialogError": new Element(),
            "#hcReloadBtn": new Element(),
        };
        this.items = ["Cotton", "Mix"].map((program) => {
            const item = new Element();
            item.dataset.program = program;
            return item;
        });
        this.open = false;
    }
    querySelector(selector) { return this.elements[selector] || null; }
    querySelectorAll(selector) { return selector === ".hc-program-item" ? this.items : []; }
    showModal() { this.open = true; }
    close() { this.open = false; }
}

async function main() {
    const calls = [];
    const states = {
        "sensor.operation": { state: "ready", entity_id: "sensor.operation" },
        "binary_sensor.remote": { state: "on" },
        "binary_sensor.remote_start": { state: "on" },
        "select.selected": { state: "Cotton", attributes: { options: ["Cotton", "Mix"] } },
        "select.active": { state: "unknown", entity_id: "select.active" },
        "button.pause": { state: "unknown" },
        "button.resume": { state: "unknown" },
        "button.stop": { state: "unknown" },
    };
    const card = new Card();
    card.setConfig({
        mode: "home_connect",
        appliance_type: "washer",
        home_connect: { washer: {
            operation_state_entity: "sensor.operation",
            remote_control_entity: "binary_sensor.remote",
            remote_start_entity: "binary_sensor.remote_start",
            program_selector_entity: "select.selected",
            selected_program_entity: "select.selected",
            active_program_entity: "select.active",
            pause_entity: "button.pause",
            resume_entity: "button.resume",
            stop_entity: "button.stop",
        } },
    });
    card._hass = {
        states,
        callService: async (...args) => { calls.push(args); },
        callWS: async () => ({ platform: "home_connect", config_entry_id: "entry-1" }),
    };
    const dialog = new Dialog();
    card.shadowRoot = { getElementById: () => dialog };
    card._handleServiceError = () => {};

    card._openProgramSelector();
    await dialog.items[1].click();
    assert(dialog.open, "Selecting a program must not close the dialog");
    assert(dialog.items[1].classList.contains("selected"));
    assert.deepStrictEqual(calls.shift(), ["select", "select_option", { entity_id: "select.selected", option: "Mix" }]);
    await dialog.elements["#startProgramBtn"].click();
    assert(!dialog.open);
    assert.deepStrictEqual(calls.shift(), ["select", "select_option", { entity_id: "select.active", option: "Mix" }]);

    card._hass.callService = async () => { throw new Error("Selection failed"); };
    card._openProgramSelector();
    await dialog.items[1].click();
    assert(dialog.open);
    assert.strictEqual(dialog.elements["#hcDialogError"].textContent, "Selection failed");
    assert(!dialog.items[1].disabled);

    card._hass.callService = async (...args) => { calls.push(args); };
    await card._hcPause();
    await card._hcResume();
    await card._hcStop();
    assert.deepStrictEqual(calls.splice(0), [
        ["button", "press", { entity_id: "button.pause" }],
        ["button", "press", { entity_id: "button.resume" }],
        ["button", "press", { entity_id: "button.stop" }],
    ]);

    await card._hcReload();
    assert.deepStrictEqual(calls.shift(), ["homeassistant", "reload_config_entry", { entry_id: "entry-1" }]);
    card._hass.callWS = async () => ({ platform: "other", config_entry_id: "entry-2" });
    await assert.rejects(card._hcReload(), /Home Connect/);
    assert.strictEqual(calls.length, 0);

    states["binary_sensor.remote_start"].state = "off";
    await assert.rejects(card._hcStart("Mix"), /Remote start/);
    assert.strictEqual(calls.length, 0);

    card._config.home_connect.washer.program_selector_entity = "select.active";
    await assert.rejects(card._hcSelectProgram("Mix"), /selected-program/);
    assert.strictEqual(calls.length, 0);

    const discovered = new Card();
    discovered._build = () => { discovered._built = true; };
    discovered._update = () => {};
    discovered.setConfig({ mode: "home_connect", appliance_type: "washer", device_id: "device-1" });
    const hass = {
        states: { "sensor.washer_operation_state": { entity_id: "sensor.washer_operation_state", state: "ready" } },
        entities: { "sensor.washer_operation_state": { device_id: "device-1" } },
    };
    discovered.hass = hass;
    assert(!discovered._config.home_connect.washer.pause_entity);
    hass.states["button.washer_pause_program"] = { entity_id: "button.washer_pause_program", state: "unknown" };
    hass.entities["button.washer_pause_program"] = { device_id: "device-1" };
    discovered.hass = hass;
    assert.strictEqual(discovered._config.home_connect.washer.pause_entity, "button.washer_pause_program");

    console.log("Home Connect program controls and reload tests passed.");
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
