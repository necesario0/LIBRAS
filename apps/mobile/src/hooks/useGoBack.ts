import { useNavigation, useRouter } from "expo-router";

/**
 * Goes back to the screen that opened this one, or to Home when there is none
 * (the screen was opened by a link, or the app was restored onto it).
 *
 * Asked of this screen's navigation, not the router: see `routerGlobalRef` in eslint.config.js.
 */
export function useGoBack(): () => void {
  const router = useRouter();
  const navigation = useNavigation();
  return () => (navigation.canGoBack() ? router.back() : router.replace("/home"));
}

/**
 * Goes back in a signed-out flow (such as Sign-up), falling back to Welcome ("/")
 * instead of the signed-in Home tab when there is no prior screen in the stack.
 */
export function useSignedOutBack(): () => void {
  const router = useRouter();
  const navigation = useNavigation();
  return () => (navigation.canGoBack() ? router.back() : router.replace("/"));
}
