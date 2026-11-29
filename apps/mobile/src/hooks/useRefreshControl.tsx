import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactElement } from "react";
import { RefreshControl } from "react-native";
import type { RefreshControlProps } from "react-native";
import { colors } from "../theme/tokens";

/**
 * Pull-to-refresh for a scrolling screen: give the result to a ScrollView or
 * FlatList as `refreshControl`. Pulling down runs every `reloads` at once and
 * keeps the spinner up until all have settled, whether or not they succeeded
 * (each fetch keeps what it showed on a failure). `offset` moves the spinner
 * down below the status bar on a screen whose list starts at the very top.
 */
export function useRefreshControl(reloads: readonly (() => Promise<unknown>)[], offset = 0): ReactElement<RefreshControlProps> {
  const [refreshing, setRefreshing] = useState(false);
  const reloadsRef = useRef(reloads);
  reloadsRef.current = reloads;
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void Promise.allSettled(reloadsRef.current.map((reload) => Promise.resolve().then(reload))).then(() => {
      if (mounted.current) setRefreshing(false);
    });
  }, []);

  return <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} tintColor={colors.primary} progressViewOffset={offset} />;
}
