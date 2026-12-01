import * as commands from "@generated/react-native";
import { bindAsyncFrameCommand } from "@/domains/library/lib/archiveAsyncInvoke";
import { BrowserController } from "@/app/lib/BrowserController";
import { platform } from "@/shared/platform/lib/platform";

/** Composition boundary: only the app runtime loads React Native and generated JSI. */
export const controller = new BrowserController(
  {
    ...commands,
    browserSnapshot: bindAsyncFrameCommand("browserSnapshot"),
    workArchiveExport: bindAsyncFrameCommand("workArchiveExport"),
    workArchivePreview: bindAsyncFrameCommand("workArchivePreview"),
    workArchivePrepare: bindAsyncFrameCommand("workArchivePrepare"),
    workArchiveImport: bindAsyncFrameCommand("workArchiveImport"),
    ready: () => commands.unikit.ready(),
  },
  platform,
);