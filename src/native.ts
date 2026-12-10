// Even Hub SDK transport for the glasses display.
// Native startup, rebuild fallback and text-only update pattern adapted from Orca Glass (MIT, 2ero20ne)
// by way of Workout Glass 0.2.x. Full upstream notice: THIRD-PARTY-NOTICES.md. No bridge, network or
// account code was reused.
import {
  CreateStartUpPageContainer, ImageContainerProperty, ImageRawDataUpdate, ImageRawDataUpdateResult,
  RebuildPageContainer, TextContainerProperty, TextContainerUpgrade, type EvenAppBridge,
} from '@evenrealities/even_hub_sdk';
import { assertPage } from './layout.ts';
import type { Frame } from './screens.ts';
import type { NativeTransport } from './writer.ts';

function containers(frame: Frame): { textObject: TextContainerProperty[]; imageObject: ImageContainerProperty[]; containerTotalNum: number } {
  assertPage(frame.page);
  const textObject = frame.page.texts.map((slot, i) => new TextContainerProperty({
    containerID: slot.id, containerName: slot.name,
    xPosition: slot.rect.x, yPosition: slot.rect.y, width: slot.rect.width, height: slot.rect.height,
    // Zero padding and border: the layout module measured the text against the full container width.
    paddingLength: 0, borderWidth: 0, textColor: slot.color,
    isEventCapture: slot.capture ? 1 : 0, content: frame.texts[i],
  }));
  const imageObject = frame.page.image ? [new ImageContainerProperty({
    containerID: frame.page.image.id, containerName: frame.page.image.name,
    xPosition: frame.page.image.rect.x, yPosition: frame.page.image.rect.y,
    width: frame.page.image.rect.width, height: frame.page.image.rect.height,
  })] : [];
  return { textObject, imageObject, containerTotalNum: textObject.length + imageObject.length };
}

export function nativeTransport(bridge: EvenAppBridge): NativeTransport {
  // createStartUpPageContainer may be called once per app session; later mounts rebuild the page.
  let startupAttempted = false;

  async function upload(frame: Frame): Promise<void> {
    if (!frame.image || !frame.page.image) return;
    // Raw Gray8, one byte per pixel; the SDK passes it on as a number list. Image sends must not overlap,
    // which the NativeWriter guarantees by running one transaction at a time.
    const result = await bridge.updateImageRawData(new ImageRawDataUpdate({
      containerID: frame.page.image.id, containerName: frame.page.image.name, imageData: frame.image.pixels(),
    }));
    if (result !== ImageRawDataUpdateResult.success) throw new Error(`Image update rejected: ${String(result)}`);
  }

  return {
    async mount(frame: Frame): Promise<void> {
      const page = containers(frame);
      let accepted = false;
      if (!startupAttempted) {
        startupAttempted = true;
        accepted = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(page)) === 0;
      }
      // After a WebView reload the host may already hold a page: fall back to a rebuild.
      if (!accepted && !await bridge.rebuildPageContainer(new RebuildPageContainer(page))) {
        throw new Error('Page mount rejected');
      }
      await upload(frame);
    },
    async updateText(frame: Frame, index: number): Promise<void> {
      const slot = frame.page.texts[index];
      const ok = await bridge.textContainerUpgrade(new TextContainerUpgrade({
        containerID: slot.id, containerName: slot.name, content: frame.texts[index],
      }));
      if (!ok) throw new Error('Text update rejected');
    },
    async updateImage(frame: Frame): Promise<void> {
      await upload(frame);
    },
  };
}
