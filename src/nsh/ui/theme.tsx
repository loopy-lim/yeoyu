import {
  context,
  effect,
  setTheme,
  type Accessor,
  type JSX,
  type Theme as NshTheme,
} from "nsh";
import {
  size,
  themes,
  type SizeTokens,
  type Theme,
} from "@/shared/ui/constants/theme";

const defaultTheme = themes.lavender;

export const ThemeContext = context<Accessor<Theme>>(() => defaultTheme);
export const TierSizesContext = context<Accessor<SizeTokens>>(() => size);

export function useTheme(): Theme {
  return ThemeContext()();
}

export function useThemeAccessor(): Accessor<Theme> {
  return ThemeContext();
}

export function useTierSizes(): SizeTokens {
  return TierSizesContext()();
}

function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

export function buildNshTheme(
  theme: Theme,
  sizes: SizeTokens = size
): NshTheme {
  const colorVars: Record<string, string | number> = {};
  for (const [role, value] of Object.entries(theme)) {
    colorVars[kebab(role)] = value;
  }
  colorVars["background"] = theme.surface;
  colorVars["foreground"] = theme.ink;
  colorVars["card"] = theme.surfaceElevated;
  colorVars["card-foreground"] = theme.ink;
  colorVars["popover"] = theme.surfaceElevated;
  colorVars["popover-foreground"] = theme.ink;
  colorVars["primary"] = theme.ink;
  colorVars["primary-foreground"] = theme.ghost;
  colorVars["secondary"] = theme.sunken;
  colorVars["secondary-foreground"] = theme.ink;
  colorVars["muted"] = theme.sunken;
  colorVars["muted-foreground"] = theme.inkMuted;
  colorVars["accent-foreground"] = theme.ghost;
  colorVars["destructive"] = theme.errorInk;
  colorVars["destructive-foreground"] = theme.noticeInk;
  colorVars["border"] = theme.cardBorder;
  colorVars["ring"] = theme.accentStrong;

  const themeVars: Record<string, string | number> = {
    radius: "9px",
    "radius-chip": "5px",
    "radius-control": "9px",
    "radius-field": "11px",
    "radius-tile": "12px",
    "radius-card": "16px",
    "radius-dialog": "18px",
    "spacing-xs": "2px",
    "spacing-sm": "4px",
    "spacing-md": "8px",
    "spacing-lg": "10px",
    "spacing-xl": "12px",
    "spacing-xxl": "16px",
    "spacing-xxxl": "20px",
    "text-micro": "10px",
    "text-small": "11px",
    "text-body": "13px",
    "text-body-plus": "14px",
    "text-input": "14px",
    "text-input-plus": "15px",
    "text-icon-size": "18px",
    "text-title": "20px",
  };
  for (const [token, px] of Object.entries(sizes)) {
    themeVars[`spacing-${kebab(token)}`] = `${px}px`;
  }

  return {
    cssVars: {
      theme: themeVars,
      light: colorVars,
      dark: colorVars,
    },
  };
}

export function ThemeScope(props: {
  theme: Accessor<Theme>;
  sizes?: Accessor<SizeTokens>;
  applyGlobal?: boolean;
  children?: JSX.Element;
}) {
  const tierSizes: Accessor<SizeTokens> = () =>
    props.sizes ? props.sizes() : size;

  if (props.applyGlobal !== false) {
    effect(() => {
      try {
        setTheme(buildNshTheme(props.theme(), tierSizes()));
      } catch {
        // Ignore theme parse failures in constrained environments.
      }
    });
  }

  return (
    <ThemeContext.Provider value={props.theme}>
      <TierSizesContext.Provider value={tierSizes}>
        {props.children}
      </TierSizesContext.Provider>
    </ThemeContext.Provider>
  );
}
