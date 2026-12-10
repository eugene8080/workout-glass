// Even Hub SDK transport for the glasses display, from Workout Glass 0.2.1.
// Native text startup/update pattern adapted from Orca Glass (MIT, 2ero20ne); full notice in
// THIRD-PARTY-NOTICES.md. No bridge, network or account code was reused.
import {
  CreateStartUpPageContainer, RebuildPageContainer, TextContainerProperty, TextContainerUpgrade, type EvenAppBridge,
} from '@evenrealities/even_hub_sdk';
import type { NativeTransport } from './writer.ts';
import {
  assertWorkoutLayout, centredNativeText, CENTRED, HINT_BRIGHTNESS, HINT_PANEL, rightAlignedNativeText, RIGHT_ALIGNED, WORKOUT_CORNERS,
} from './layout.ts';

export type Panel = {
  containerID: number; containerName: string; content: string; xPosition: number; yPosition: number;
  width: number; height: number; isEventCapture: number; paddingLength: number;
  /** Text brightness 0-4 (SDK 0.0.14+). Set on the hint only; the other panels keep the device default 4. */
  textColor?: number;
};

/**
 * One text container per panel (six since 1.1.2). The timer's, at the top centre since 1.1.3, captures input
 * (one capture container per page, as the SDK requires). `content` is an encoded Frame (panels.ts encodeFrame).
 */
export function panels(content: string): Panel[] {
  const frame: unknown = JSON.parse(content);
  const lines = typeof frame === 'object' && frame !== null ? (frame as { panels?: unknown }).panels : undefined;
  const flash = typeof frame === 'object' && frame !== null ? (frame as { flash?: unknown }).flash : undefined;
  if (!Array.isArray(lines) || lines.length !== WORKOUT_CORNERS.length || !lines.every(line => typeof line === 'string') ||
      typeof flash !== 'boolean') throw new Error('Invalid native panels');
  assertWorkoutLayout(WORKOUT_CORNERS);
  return (lines as string[]).map((line, i) => {
    const rect = WORKOUT_CORNERS[i];
    const panel: Panel = { containerID: i ? 6 + i : 2, containerName: i ? `wg-corner-${i}` : 'wg-timer',
      xPosition: rect.x, yPosition: rect.y, width: rect.width, height: rect.height, paddingLength: 0,
      // The right-hand panels are right-aligned against the 8 px right inset; the timer is centred on x 288.
      isEventCapture: i ? 0 : 1,
      content: RIGHT_ALIGNED.includes(i) ? rightAlignedNativeText(line, rect.width) : CENTRED.includes(i) ? centredNativeText(line, rect.width) : line };
    // The hint is drawn one step dimmer, and at full brightness while it flashes after a single press.
    if (i === HINT_PANEL) panel.textColor = flash ? HINT_BRIGHTNESS.flash : HINT_BRIGHTNESS.rest;
    return panel;
  });
}

export function nativeTransport(bridge: EvenAppBridge): NativeTransport {
  // createStartUpPageContainer may be called once per app session; later mounts rebuild the page.
  let startupAttempted = false;
  return {
    async mount(content: string): Promise<void> {
      const text = panels(content);
      const page = { containerTotalNum: text.length, textObject: text.map(line => new TextContainerProperty(line)) };
      let accepted = false;
      if (!startupAttempted) {
        startupAttempted = true;
        accepted = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(page)) === 0;
      }
      // After a WebView reload the host may already hold a page: fall back to a rebuild.
      if (!accepted && !await bridge.rebuildPageContainer(new RebuildPageContainer(page))) {
        throw new Error('Native page mount rejected; retrying on next tick');
      }
    },
    async update(content: string): Promise<void> {
      // Text-only updates avoid firmware layout resets. Content stays well below 900 UTF-8 bytes. The hint
      // passes its brightness on every update; omitting textColor would keep the container's current level.
      for (const line of panels(content)) {
        if (!await bridge.textContainerUpgrade(new TextContainerUpgrade({
          containerID: line.containerID, containerName: line.containerName, content: line.content,
          ...(line.textColor === undefined ? {} : { textColor: line.textColor }),
        }))) throw new Error('Native text update rejected; next tick remounts');
      }
    },
  };
}
