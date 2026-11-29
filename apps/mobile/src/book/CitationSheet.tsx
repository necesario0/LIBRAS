import { Pressable, StyleSheet, Text, View } from "react-native";
import { CITATION_STYLES, CITATION_STYLE_LABELS, citation } from "@libras/shared";
import type { CitationStyle, CitedBook } from "@libras/shared";
import { BottomSheet } from "../components/BottomSheet";
import { colors, fontFamily, fontSize, lineHeightFor, radii, spacing } from "../theme/tokens";

/**
 * Copy citation on the Book page: a sheet with the Book cited in APA 7th and
 * MLA 9th, each shown in full. Tapping one picks it (`onPick`); the Book page
 * closes the sheet, copies it and confirms with its toast.
 */
export function CitationSheet({
  book,
  visible,
  onPick,
  onClose,
}: {
  book: CitedBook;
  visible: boolean;
  onPick: (style: CitationStyle, text: string) => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet visible={visible} title="Copy citation" onClose={onClose} closeLabel="Close citations" testID="citation-sheet">
      <View style={styles.options}>
        {CITATION_STYLES.map((style) => {
          const text = citation(book, style);
          return (
            <Pressable
              key={style}
              accessibilityRole="button"
              accessibilityLabel={`Copy ${CITATION_STYLE_LABELS[style]} citation: ${text}`}
              onPress={() => onPick(style, text)}
              style={({ pressed }) => [styles.option, pressed && styles.pressed]}
              testID={`citation-${style}`}
            >
              <View style={styles.head}>
                <Text style={styles.style}>{CITATION_STYLE_LABELS[style]}</Text>
                <Text style={styles.copy}>Copy</Text>
              </View>
              <Text style={styles.text} testID={`citation-${style}-text`}>
                {text}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  options: { gap: spacing.md },
  option: { borderWidth: 1, borderColor: colors.panelBorder, borderRadius: radii.panel, padding: spacing.lg, gap: spacing.sm },
  pressed: { backgroundColor: colors.surface },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: spacing.md },
  style: { fontFamily: fontFamily.semiBold, fontSize: fontSize.body, lineHeight: lineHeightFor(fontSize.body), color: colors.black },
  copy: { fontFamily: fontFamily.semiBold, fontSize: fontSize.label, lineHeight: lineHeightFor(fontSize.label), color: colors.primary },
  text: { fontFamily: fontFamily.regular, fontSize: fontSize.label, lineHeight: lineHeightFor(fontSize.label), color: colors.textSecondary },
});
