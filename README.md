<img src="thumbnail.png" width="80" height="80" alt="Device Canvas logo">

# Device Canvas

Run an iOS simulator or Android emulator beside your Agent Zero v3 chat. Watch an agent test a mobile app, take over with the mouse or keyboard, or collapse the sidebar and keep working with the live floating preview.

Install the release ZIP in **Settings → Plugins**, enable **Device Canvas**, and open a chat. Choose **Devices** on the right rail. The catalog groups iOS simulators and Android emulators and shows the running state of each target. The plugin has been tested on the Agent Zero v3 preview tagged `pre-v3.4`.

## Pair a device host

On a Mac with Xcode, or a Mac/Linux workstation with the Android SDK, extract the plugin ZIP and open its `host` directory. Android requires the SDK command-line tools, Platform-Tools, Emulator, ffmpeg with libx264, and an AVD with an installed system image. Use Node 22.12 or later. In Devices, open the host settings and copy the **client public key**.

```sh
npm ci --omit=dev --ignore-scripts
node server.mjs --client-key 'ssh-ed25519 PUBLIC_KEY_FROM_AGENT_ZERO'
```

Paste the companion’s **host public key** into its pairing form. The companion listens on loopback port 5094 and accepts a private forward to its device service. On Docker Desktop enter `host.docker.internal`. For a remote machine start the companion with `--bind` set to its private network address and enter that address in Agent Zero. Keep the companion running during use. To let agents drive this host, append `--allow-agent` to the launch command and enable the permission switch in the relevant chat.

## View and interact

Start or open a device. Drag the sidebar divider to resize the live view. The rail provides hardware navigation, orientation, appearance, text size, platform settings, screenshot download, and flat or 3D presentation. In 3D, drag the screen to interact, drag the frame or Alt-drag to orbit, use the trackpad to turn the handset, and choose **Restore 3D view** to recenter. The stream requests native device resolution. iOS uses high-quality MJPEG and Android uses H.264. Android playback requires WebCodecs in a secure context such as localhost or HTTPS.

Closing the Devices sidebar or selecting **Float device over chat** keeps the current screen in a draggable preview. Drag the top grip to move it or drag a corner to resize it. The screen accepts taps, swipes and keyboard input. Hover or focus the window to reveal **Open in sidebar**, **Expand device preview** and **Close floating preview**. Touch devices show these controls continuously. The grip and bottom-right resize handle also accept the arrow keys. The preview remembers its position for the chat in this browser tab. Dismissing it releases the viewer and leaves the device and agent session running.

Use **Device tools → Open app or Expo URL** to launch an installed app. For local Expo, supply the Expo Go or development build ID and a Metro URL reachable from the device. An Android emulator can use `exp://127.0.0.1:8098` after a host-side `adb -s emulator-5554 reverse tcp:8098 tcp:8098` for Metro on that port. Substitute your own serial and port.

## Agents and subagents

Turn on **Allow this chat and its subagents to use devices**. For mobile development, an agent can load the device-control skill and open an appropriate target using an explicit platform, device name or ID, current selection, or project metadata. If several devices match equally, it receives candidates. A new agent selection appears in the parent chat's floating preview when the sidebar is closed. An open sidebar shows the device there.

Agents can launch apps, read accessibility snapshots, tap, swipe, type, navigate home or back, and attach screenshots to their own conversations. Subagents obtain their own handles. Related agents serialize commands on a shared target and can use different devices concurrently. Turn off the switch to revoke the family grant. Closing a session leaves the device running. Power-off is an explicit user action.

The host keeps its identity under `~/.local/state/a0-device-canvas`. The plugin stores its pairing under `/a0/usr/.device-canvas`.

## App Store Connect

Device Canvas includes 26 App Store Connect skills for TestFlight, releases, signing, listings, screenshots and business workflows. In **Devices → App Store Connect**, choose a project, paste Apple’s Issuer ID and select your team’s `.p8` file. **Verify and save** tests read access and stores the key in Agent Zero Secrets. The same setup is available in plugin settings.

Ask an agent to find your app by bundle ID, list the groups for a TestFlight build, or prepare store screenshots on the simulator. [Workflows and account setup](APP-STORE-CONNECT.md) · [ASC skills license](LICENSE-ASC-skills)

## Building from source

The plugin ships its viewer and icons prebuilt. To reproduce them from the source repository, use Node.js 22.12 or newer and a clean checkout of T3 Code at the revision below. Run these commands from the Device Canvas repository root.

```sh
git clone https://github.com/pingdotgg/t3code.git ../t3code
git -C ../t3code checkout --detach 23edd5bf83519a18e85277abc618d79e07447513
npm ci --prefix dev --ignore-scripts
T3CODE_SOURCE=../t3code node dev/build.mjs
git diff --exit-code -- webui/vendor
```

To build the installable ZIP from a committed revision, run `git archive --format=zip -o ../device_canvas.zip HEAD`.

## Credits and licensing

Device Canvas is distributed under the [MIT license](LICENSE). Its device rendering and gesture code comes from [T3 Code](https://github.com/pingdotgg/t3code/tree/23edd5bf83519a18e85277abc618d79e07447513/packages/client-runtime/src/device). The viewer bundles Three.js and the controls use Lucide icons. Their notices are included with the plugin. [T3 Code license](LICENSE-T3) · [Three.js license](webui/vendor/LICENSE-three) · [Lucide license](webui/vendor/LICENSE-lucide)
