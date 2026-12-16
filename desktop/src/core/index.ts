import { OnyxEventBus } from "./events";
import { OnyxLogger } from "./logger";
import { OnyxModuleRegistry } from "./module-registry";

export class OnyxCore {
  readonly events: OnyxEventBus;
  readonly logger: OnyxLogger;
  readonly modules: OnyxModuleRegistry;
  readonly startedAt: string;

  constructor() {
    this.startedAt = new Date().toISOString();
    this.events = new OnyxEventBus();
    this.logger = new OnyxLogger();
    this.modules = new OnyxModuleRegistry(this.events);
    this.modules.register({
      id: "onyx-core",
      name: "ONYX Core Infrastructure",
      version: "1.0.0-beta.1",
      status: "ready",
      capabilities: ["events", "redacted-logging", "module-registry"],
    });
  }
}

export { OnyxEventBus } from "./events";
export { OnyxLogger, redactSensitiveText } from "./logger";
export { OnyxModuleRegistry } from "./module-registry";
