import type { CoreModuleInfo } from "../../../shared/types";
import type { OnyxEventBus } from "./events";

export class OnyxModuleRegistry {
  private readonly modules = new Map<string, CoreModuleInfo>();
  private readonly events: OnyxEventBus;

  constructor(events: OnyxEventBus) {
    this.events = events;
  }

  register(input: Omit<CoreModuleInfo, "registeredAt">): CoreModuleInfo {
    const record: CoreModuleInfo = {
      ...input,
      registeredAt: new Date().toISOString(),
    };
    this.modules.set(record.id, record);
    this.events.emit("core:module-registered", {
      id: record.id,
      name: record.name,
      version: record.version,
    });
    return record;
  }

  updateStatus(
    id: string,
    status: CoreModuleInfo["status"],
    detail?: string,
  ): CoreModuleInfo | null {
    const existing = this.modules.get(id);
    if (!existing) return null;
    const next: CoreModuleInfo = {
      ...existing,
      status,
      ...(detail !== undefined ? { detail } : {}),
    };
    this.modules.set(id, next);
    this.events.emit("core:module-status", {
      id,
      status,
      ...(detail ? { detail } : {}),
    });
    return next;
  }

  list(): CoreModuleInfo[] {
    return Array.from(this.modules.values());
  }

  get(id: string): CoreModuleInfo | null {
    return this.modules.get(id) ?? null;
  }
}
