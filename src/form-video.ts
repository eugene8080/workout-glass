import {
  ImageContainerProperty, ImageRawDataUpdate, ImageRawDataUpdateResult,
  RebuildPageContainer, TextContainerProperty, TextContainerUpgrade, type EvenAppBridge,
} from '@evenrealities/even_hub_sdk';
import { centredNativeText } from './glass/layout.ts';
import { formClip, type FormClip } from './form-video-catalog.ts';

const width = 256;
const height = 144;
const framesPerSecond = 5;
const image = { containerID: 1, containerName: 'form-frame' };
const text = { containerID: 2, containerName: 'form-caption' };
export const hasFormVideo = (exercise: string): boolean => Boolean(formClip(exercise));

export class FormVideo {
  private dialog = document.querySelector<HTMLDialogElement>('#form-video')!;
  private video = this.dialog.querySelector('video')!;
  private muteButton = this.dialog.querySelector<HTMLButtonElement>('#form-video-audio')!;
  private playButton = this.dialog.querySelector<HTMLButtonElement>('#form-video-play')!;
  private caption = this.dialog.querySelector<HTMLElement>('#form-video-caption')!;
  private status = this.dialog.querySelector<HTMLElement>('#form-video-status')!;
  private title = this.dialog.querySelector<HTMLElement>('#form-video-title')!;
  private sourceLink = this.dialog.querySelector<HTMLAnchorElement>('#form-video-source')!;
  private licenseLink = this.dialog.querySelector<HTMLAnchorElement>('#form-video-license')!;
  private canvas = Object.assign(document.createElement('canvas'), { width, height });
  private context = this.canvas.getContext('2d', { willReadFrequently: true });
  private pixels = new Uint8Array(width * height);
  private timer: number | undefined;
  private writing = false;
  private mounted = false;
  private hudFailed = false;
  private epoch = 0;
  private lastSlot = -1;
  private lastCaption = '';
  private clip: FormClip | undefined;
  private bridge: () => EvenAppBridge | null;
  private workoutWrite: () => Promise<boolean> | null;
  private restored: () => void;

  constructor(bridge: () => EvenAppBridge | null, workoutWrite: () => Promise<boolean> | null, restored: () => void) {
    this.bridge = bridge;
    this.workoutWrite = workoutWrite;
    this.restored = restored;
    this.dialog.querySelector('form')!.addEventListener('submit', event => {
      event.preventDefault();
      this.close();
    });
    this.dialog.addEventListener('cancel', event => { event.preventDefault(); this.close(); });
    this.muteButton.onclick = () => { this.video.muted = !this.video.muted; this.updateControls(); };
    this.playButton.onclick = () => {
      if (!this.video.paused) this.video.pause();
      else {
        if (this.video.ended) {
          this.lastSlot = -1;
          this.video.currentTime = 0;
        }
        this.play();
      }
    };
    this.video.addEventListener('play', () => { this.updateControls(); this.schedule(); });
    this.video.addEventListener('pause', () => this.updateControls());
    this.video.addEventListener('ended', () => this.updateControls());
    this.video.addEventListener('error', () => {
      if (this.dialog.open) this.status.textContent = 'The exercise video could not load.';
    });
  }

  get ownsDisplay(): boolean { return this.dialog.open || this.writing; }

  open(exercise: string): void {
    const clip = formClip(exercise);
    if (!clip || this.dialog.open) return;
    this.clip = clip;
    this.epoch++;
    this.mounted = this.hudFailed = false;
    this.lastSlot = -1;
    this.lastCaption = '';
    this.caption.textContent = '';
    this.status.textContent = '';
    this.video.muted = true;
    this.title.textContent = clip.title;
    this.sourceLink.href = clip.source;
    this.sourceLink.textContent = clip.title + ' footage by ' + clip.credit;
    this.licenseLink.href = clip.license.url;
    this.licenseLink.textContent = clip.license.name;
    this.video.src = clip.url;
    this.dialog.showModal();
    this.updateControls();
    this.play();
  }

  close(): void {
    if (!this.dialog.open) return;
    this.epoch++;
    window.clearTimeout(this.timer);
    this.timer = undefined;
    this.dialog.close();
    this.video.pause();
    this.video.muted = true;
    this.video.removeAttribute('src');
    this.video.load();
    if (!this.writing) this.restored();
  }

  private play(): void {
    const epoch = this.epoch;
    void this.video.play().catch(() => {
      if (this.epoch === epoch) this.status.textContent = 'Tap Play to start the video.';
    });
  }

  private updateControls(): void {
    this.muteButton.textContent = this.video.muted ? 'Unmute' : 'Mute';
    this.playButton.textContent = this.video.ended ? 'Replay' : this.video.paused ? 'Play' : 'Pause';
  }

  private schedule(): void {
    if (!this.dialog.open || this.writing || this.video.paused || this.timer !== undefined) return;
    this.timer = window.setTimeout(() => {
      this.timer = undefined;
      void this.render();
    }, 16);
  }

  private async render(): Promise<void> {
    if (!this.dialog.open || this.video.paused || this.writing || !this.clip) return;
    const epoch = this.epoch;
    const time = this.video.currentTime;
    const cue = this.clip.cues.find(entry => time >= entry.time)?.line ?? '';
    if (this.caption.textContent !== cue) this.caption.textContent = cue;
    const bridge = this.bridge();
    if (!bridge || this.hudFailed) { this.schedule(); return; }
    const slot = Math.floor(time * framesPerSecond);
    if (slot === this.lastSlot || this.video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      this.schedule();
      return;
    }
    this.writing = true;
    try {
      if (!this.mounted) {
        await this.workoutWrite();
        if (epoch !== this.epoch) return;
        if (!await bridge.rebuildPageContainer(new RebuildPageContainer({
          containerTotalNum: 2,
          imageObject: [new ImageContainerProperty({ ...image, xPosition: 160, yPosition: 40, width, height })],
          textObject: [new TextContainerProperty({
            ...text, xPosition: 112, yPosition: 200, width: 352, height: 42,
            isEventCapture: 1, content: centredNativeText(cue, 352),
          })],
        }))) throw new Error('Video layout rejected');
        if (epoch !== this.epoch) return;
        this.mounted = true;
        this.lastCaption = cue;
      }
      if (cue !== this.lastCaption) {
        if (!await bridge.textContainerUpgrade(new TextContainerUpgrade({
          ...text, content: centredNativeText(cue, 352),
        }))) throw new Error('Video caption rejected');
        if (epoch !== this.epoch) return;
        this.lastCaption = cue;
      }
      this.lastSlot = Math.floor(this.video.currentTime * framesPerSecond);
      const result = await bridge.updateImageRawData(new ImageRawDataUpdate({ ...image, imageData: this.frame() }));
      if (result !== ImageRawDataUpdateResult.success) throw new Error('Video frame rejected');
    } catch {
      if (epoch === this.epoch) {
        this.hudFailed = true;
        this.status.textContent = 'Glasses video is unavailable. You can keep watching on the phone.';
      }
    } finally {
      this.writing = false;
      if (this.dialog.open) this.schedule();
      else this.restored();
    }
  }

  private frame(): Uint8Array {
    const context = this.context!;
    context.fillStyle = '#000';
    context.fillRect(0, 0, width, height);
    const scaledWidth = Math.round(height * this.video.videoWidth / this.video.videoHeight);
    context.drawImage(this.video, (width - scaledWidth) / 2, 0, scaledWidth, height);
    const rgba = context.getImageData(0, 0, width, height).data;
    for (let i = 0; i < this.pixels.length; i++) {
      const index = i * 4;
      const luminance = (54 * rgba[index] + 183 * rgba[index + 1] + 19 * rgba[index + 2]) / 256;
      this.pixels[i] = Math.min(255, Math.max(0, (luminance - 45) * 1.22)) & 0xf0;
    }
    return this.pixels;
  }
}
