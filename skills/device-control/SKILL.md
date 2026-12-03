---
name: device-control
description: Run and visually verify iOS, Android and Expo apps on a simulator or emulator, including in subagents.
allowed-tools:
  - device_canvas
metadata:
  tool:
    name: device_canvas
    parameters:
      type: object
      required: [action]
      properties:
        action: {type: string, enum: [status, list, open, launch, snapshot, tap, swipe, home, back, text, screenshot, close]}
        platform: {type: string, enum: [ios, android]}
        id: {type: string}
        name: {type: string}
        handle: {type: string}
        app: {type: string}
        url: {type: string}
        ref: {type: string}
        text: {type: string}
        points: {type: array, minItems: 4, maxItems: 4, items: {type: integer}}
---
# Device control

Use this skill when mobile development needs an app launch, visual check, gesture, regression reproduction or Expo preview. The Devices rail lets the user grant control to the current chat and its subagents.

1. Call `open` with the platform the user or framework requires and any named device. An iOS build needs iOS, an Android build needs Android, and Expo can run on either supported platform. With no explicit platform, the tool checks the active project's native or Expo metadata. It prefers a compatible selection already in use by this chat or its family. If it returns candidates, use the user's specified target or ask which one to open. `list` shows the host inventory. Opening brings the selected device into the user's sidebar.
2. Keep the handle returned by your own `open` call. Launch an installed app with its bundle or package ID. For Expo Go or a development build, include a Metro URL reachable from the chosen device. For Expo Go use `host.exp.exponent` on Android or `host.exp.Exponent` on iOS. Wait for the project screen.
3. Use `snapshot` for accessibility elements, `tap` with a current element reference, and `text` for the focused field. `swipe` accepts four integer device coordinates. `home` leaves the app and `back` is Android-only. `screenshot` puts the actual image in your conversation and returns its chat media path. Verify that the expected screen changed after interacting.
4. When delegating, give the subordinate the platform, device name or ID, app and task. Each subordinate loads the skill and calls `open` itself. Different targets can run concurrently. Related agents can hand off the same target and share its app session. Coordinate multistep interactions on a shared screen and take a fresh snapshot after a handoff. Other chats can observe but cannot take an active controller. `close` releases your handle and leaves the device running.
