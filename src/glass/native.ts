// Even Hub SDK transport for the glasses display, from Workout Glass 0.2.1.
// Native text startup/update pattern adapted from Orca Glass (MIT, 2ero20ne); full notice in
// THIRD-PARTY-NOTICES.md. No bridge, network or account code was reused.
import {
  CreateStartUpPageContainer, RebuildPageContainer, TextContainerProperty, TextContainerUpgrade, type EvenAppBridge,
} from '@evenrealities/even_hub_sdk';
import type { NativeTransport } from './writer.ts';
import { assertWorkoutLayout, rightAlignedNativeText, RIGHT_ALIGNED, WORKOUT_CORNERS } from './layout.ts';

export type Panel = {
  containerID: number; containerName: string; content: string; xPosition: number; yPosition: number;
  width: number; height: number; isEventCapture: number; paddingLength: number;
};

/** One text container per panel (five since 1.1.1). The top-right one captures input (one capture container per page, as the SDK requires). */
export function panels(content: string): Panel[] {
  const lines: unknown = JSON.parse(content);
  if (!Array.isArray(lines) || lines.length !== WORKOUT_CORNERS.length || !lines.every(line => typeof line === 'string')) throw new Error('Invalid native panels');
  assertWorkoutLayout(WORKOUT_CORNERS);
  return (lines as string[]).map((line, i) => {
    const rect = WORKOUT_CORNERS[i];
    return { containerID: i ? 6 + i : 2, containerName: i ? `wg-corner-${i}` : 'wg-timer',
      xPosition: rect.x, yPosition: rect.y, width: rect.width, height: rect.height, paddingLength: 0,
      // The right-hand panels are right-aligned against the 8 px right inset.
      isEventCapture: i ? 0 : 1, content: RIGHT_ALIGNED.includes(i) ? rightAlignedNativeText(line, rect.width) : line };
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
      // Text-only updates avoid firmware layout resets. Content stays well below 900 UTF-8 bytes.
      for (const line of panels(content)) {
        if (!await bridge.textContainerUpgrade(new TextContainerUpgrade({
          containerID: line.containerID, containerName: line.containerName, content: line.content,
        }))) throw new Error('Native text update rejected; next tick remounts');
      }
    },
  };
}
