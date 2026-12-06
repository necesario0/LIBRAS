# Checking app UI on the Android emulator (Windows)

Step 6 of [SKILL.md](SKILL.md) for a change to `apps/mobile`. Build a debug APK once, then let Metro serve your JavaScript, so a change reloads in about a second. Build a release APK (`npm run build:apk -w @libras/mobile`) only for native changes or a final Maestro run.

## 1. Emulator

Run `adb devices`. If another worktree already uses an emulator, use it and leave it running when you finish; do not start a second one. Otherwise start the `Medium_Phone` AVD (Android 8, x86) without a window:

```bash
"$LOCALAPPDATA/Android/Sdk/emulator/emulator" -avd Medium_Phone -no-window -no-audio -no-boot-anim
```

Run it in the background, then wait until `adb shell getprop sys.boot_completed` prints `1`.

## 2. Debug build

`npx expo run:android` fails here: it asks for a device in non-interactive mode, and Ninja breaks on Windows' 260-character path limit. Build with Gradle directly and the repo's long-path fix instead:

```bash
cd apps/mobile
npx expo prebuild --platform android --no-install
export JAVA_HOME="C:/Program Files/Android/Android Studio/jbr" ANDROID_HOME="$LOCALAPPDATA/Android/Sdk"
export LIBRAS_NATIVE_BUILD_DIR=C:/lbu LIBRAS_CMAKE_VERSION=3.31.6 LIBRAS_PUSH=off EXPO_PUBLIC_API_URL=http://127.0.0.1:3000
cd android && ./gradlew.bat assembleDebug -x lint -x test -I ../scripts/short-native-build.init.gradle -PreactNativeArchitectures=x86
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

The first build takes about 6 minutes. `android/` is gitignored. Set any build-time variable your change reads, such as `LIBRAS_VERSION_NAME=1.2.0 LIBRAS_VERSION_CODE=1002000` to act as a release build.

## 3. Run it

```bash
adb reverse tcp:8081 tcp:8081    # Metro
adb reverse tcp:3000 tcp:3000    # local API
adb reverse tcp:54321 tcp:54321  # local Supabase images
```

Start the local API (step 6 of SKILL.md), then Metro from `apps/mobile` with the same variables as the build: `npx expo start --port 8081`. Without `CI=1`, Metro reloads edits by itself. With `CI=1` it never reloads, so restart it with `--clear` after an edit. Launch the app with `adb shell am start -n ph.edu.umak.libras/.MainActivity`.

## 4. Look at it

- Screenshot: `adb exec-out screencap -p > shot.png`, then open the image and read it. The dark "Open debugger to view warnings" strip at the bottom is the debug build's log box, not the app.
- Tap: `adb shell input tap <x> <y>` in screen pixels (1080 by 2400 on `Medium_Phone`).
- Restart cold to test anything stored on the phone: `adb shell am force-stop ph.edu.umak.libras`, then start it again.
- Android 8 draws no `boxShadow`. A white card on a white screen needs a border (`colors.border`) to read as a card.

Check every state the change adds, not only the first one: for example the banner, its dismissal, the dismissal after a restart and the blocking screen.

## 5. Clean up

Stop Metro and the API (find their process with `netstat -ano | grep ":8081 .*LISTENING"` and `taskkill //PID <pid> //T //F`). Run `adb emu kill` only for an emulator you started.
