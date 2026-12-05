// Picks and shrinks a photo for the support chat, returned as base64 JPEG (bridge.request only sends JSON).
// The native modules are checked before their JS is loaded: on a host built without them the photo
// button just stays hidden instead of crashing the mini app.
import { requireOptionalNativeModule } from "expo-modules-core";

const MAX_SIDE = 1600;
const QUALITY = 0.7;

export type PickedPhoto = { key: string; uri: string; base64: string; width: number; height: number };

type Modules = { picker: typeof import("expo-image-picker"); manipulator: typeof import("expo-image-manipulator") };
let modules: Promise<Modules | null> | null = null;

export function photoModules() {
  if (!modules) {
    const native = Boolean(requireOptionalNativeModule("ExponentImagePicker") && requireOptionalNativeModule("ExpoImageManipulator"));
    modules = native
      ? Promise.all([import("expo-image-picker"), import("expo-image-manipulator")]).then(([picker, manipulator]) => ({ picker, manipulator })).catch(() => null)
      : Promise.resolve(null);
  }
  return modules;
}

export async function pickPhoto(): Promise<PickedPhoto | null> {
  const m = await photoModules();
  if (!m) return null;
  const result = await m.picker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    quality: 1,
    preferredAssetRepresentationMode: m.picker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  });
  const asset = result.canceled ? null : result.assets[0];
  if (!asset) return null;
  const { ImageManipulator, SaveFormat } = m.manipulator;
  const context = ImageManipulator.manipulate(asset.uri);
  if (Math.max(asset.width, asset.height) > MAX_SIDE) context.resize(asset.width >= asset.height ? { width: MAX_SIDE } : { height: MAX_SIDE });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ compress: QUALITY, format: SaveFormat.JPEG, base64: true });
  if (!saved.base64) return null;
  return { key: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, uri: saved.uri, base64: saved.base64, width: saved.width, height: saved.height };
}
