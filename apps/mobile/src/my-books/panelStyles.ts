import { StyleSheet } from "react-native";
import { colors, fontFamily, fontSize, lineHeightFor, radii, spacing } from "../theme/tokens";

/** The message panels and section labels the segments of My Books share. */
export const panelStyles = StyleSheet.create({
  segment: { gap: spacing.lg },
  spinner: { marginTop: spacing.xl },
  section: { fontFamily: fontFamily.semiBold, fontSize: fontSize.small, lineHeight: lineHeightFor(fontSize.small), color: colors.textMuted },
  panel: { borderWidth: 1, borderColor: colors.panelBorder, borderRadius: radii.option, padding: spacing.md + 2, gap: spacing.xs },
  failed: { borderWidth: 0, borderColor: "transparent", backgroundColor: colors.dangerSurface, borderRadius: radii.option, padding: spacing.md + 2 },
  panelTitle: { fontFamily: fontFamily.semiBold, fontSize: fontSize.note, lineHeight: lineHeightFor(fontSize.note), color: colors.black },
  failedTitle: { color: colors.danger },
  panelBody: { fontFamily: fontFamily.regular, fontSize: fontSize.label, lineHeight: lineHeightFor(fontSize.label), color: colors.textSecondary, marginBottom: spacing.sm },
  notice: { fontFamily: fontFamily.regular, fontSize: fontSize.small, lineHeight: lineHeightFor(fontSize.small) + 2, color: colors.textSecondary },
  failedNotice: { fontFamily: fontFamily.medium, fontSize: fontSize.small, lineHeight: lineHeightFor(fontSize.small) + 2, color: colors.danger },
});
