<img src="thumbnail.png" width="80" height="80" alt="Device Canvas logo">

# Device Canvas

Run an iOS simulator or Android emulator beside your Agent Zero v3 chat. Watch an agent test a mobile app, take over with the mouse or keyboard, or collapse the sidebar and keep working with the live floating preview.

Install the release ZIP in **Settings → Plugins**, enable **Device Canvas**, and open a chat. Choose **Devices** on the right rail. The catalog groups iOS simulators and Android emulators and shows the running state of each target. The plugin has been tested on the Agent Zero v3 preview tagged `pre-v3.4`.

## Pair a device host

After installing Device Canvas from the Plugin Hub, choose **Open Devices** in the plugin’s settings or select **Devices** in a chat. On first use the setup page opens automatically. Opening Devices from settings starts a chat if you have none selected.

**A0 Launcher:** choose **Connect with A0 Launcher**. The plugin uses the connected computer shown on the button’s setup card. If needed, open **Host access** for this instance in Launcher and enable **Edit files** and **Run commands**. Device Canvas updates the button while this page is open. A supported standalone A0 CLI with shell and write access offers **Connect computer**. Either button installs the companion, verifies its SSH identity and opens your device list.

For a new computer, choose **Copy setup command** and paste it into Terminal on the Mac or Linux machine that runs your devices. This one-use command retrieves the companion from your own Agent Zero, installs the pinned dependencies, and starts it in the background. Return to Devices. Pairing finishes automatically, and you can close Terminal. Use **Show command** to select it manually if the browser blocks clipboard access.

The setup command is valid for 15 minutes. It needs a network route from the device computer to the Agent Zero URL in your browser. The companion runs as your user until stopped or the host restarts. To start it again, repeat setup. The terminal prints the stop command. Code and the companion log are stored under `~/.local/share/agent-zero/device-canvas/` by default.

Setup uses a working Node.js 22.12+ and npm, or installs a checksum-verified private Node.js 24.23.0 runtime on ARM64 and x86-64 macOS or glibc Linux. iOS requires a Mac with Xcode. Android requires a Mac or Linux workstation with the Android SDK command-line tools, Platform-Tools, Emulator, ffmpeg with libx264, and an AVD with an installed system image.

**Connection options** provides the host address, SSH port and companion listen address. The defaults suit Docker Desktop on the same computer. For a remote or Linux Docker host, use an address reachable from Agent Zero and bind the companion to its private network interface. Choose these options before starting setup. **Allow agent control on this host** starts checked. Clear it before setup for a manual-only host. Each chat and its subagents still need a separate grant in Devices. Rerunning setup applies your choice to the running companion and remembers it for this host.

**Pair manually with SSH keys** supports existing companions. From the plugin’s `host` folder, run the following with the client public key shown in the form. Paste the host public key printed by the companion, enter its address and choose **Connect host**.

```sh
npm ci --omit=dev --ignore-scripts
node server.mjs --client-key 'ssh-ed25519 PUBLIC_KEY_FROM_AGENT_ZERO'
```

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

The Apple and Android marks come from [Simple Icons 16.39.0](https://github.com/simple-icons/simple-icons/tree/16.39.0/icons). Apple is a trademark of Apple Inc. The Android robot is reproduced from work created and shared by Google and used under the [Creative Commons Attribution 3.0 license](https://creativecommons.org/licenses/by/3.0/).
