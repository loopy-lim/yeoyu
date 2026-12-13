import { BrowserController } from "@/app/lib/BrowserController";
import * as commands from "@/shared/core/commands";
import { nshPlatform } from "@/shared/platform/lib/nshPlatform";

export const nshController = new BrowserController(
  {
    ...commands,
    ready: () => commands.ready(),
  },
  nshPlatform
);
