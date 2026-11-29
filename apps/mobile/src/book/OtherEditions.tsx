import { StyleSheet, Text, View } from "react-native";
import type { BookSearchResult } from "@libras/shared";
import { BookResultRow } from "../home/BookResultRow";
import { colors, fontFamily, fontSize, lineHeightFor } from "../theme/tokens";

/**
 * Other editions on the Book page: the other Books of the same work anywhere
 * in the catalog, newest first, as compact result rows (cover, title with its
 * edition, authors, year and availability). Tapping one opens it in place of
 * this page (`onOpen`), so Book sheets never stack. Nothing when there are none.
 */
export function OtherEditions({ editions, onOpen }: { editions: readonly BookSearchResult[] | undefined; onOpen: (id: string) => void }) {
  // An API from before #85 sends no other editions at all.
  if (editions === undefined || editions.length === 0) return null;
  return (
    <View testID="book-other-editions">
      <Text style={styles.heading} accessibilityRole="header">
        Other editions
      </Text>
      {editions.map((edition) => (
        <BookResultRow key={edition.id} book={edition} onPress={() => onOpen(edition.id)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // As the Book page's other headings ("About this book", "ISBN").
  heading: { fontFamily: fontFamily.regular, fontSize: fontSize.body, lineHeight: lineHeightFor(fontSize.body), letterSpacing: -0.64, color: colors.black, marginBottom: 2 },
});
