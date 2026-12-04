import * as THREE from "three";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";

export async function loadGamepad(base, environmentMap) {
  const textures = new THREE.TextureLoader();
  const load = async (url) => {
    const texture = await textures.loadAsync(url);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
  };
  const [model, shell, menu] = await Promise.all([
    new OBJLoader().loadAsync(`${base}wiiu/wiiu_gamepad.obj`),
    load(`${base}wiiu/wii_u.webp`),
    load(`${import.meta.env.BASE_URL}images/tairu-home.webp`),
  ]);
  const pad = model.getObjectByName("wii_u");
  const screen = model.getObjectByName("wii_u_screen");
  if (!pad || !screen)
    throw new Error("wiiu_gamepad.obj is missing its shell or screen");
  pad.name = "Pad";
  screen.name = "Screen";
  pad.material = new THREE.MeshStandardMaterial({
    map: shell,
    roughness: 0.34,
    metalness: 0,
    envMap: environmentMap,
    envMapIntensity: 0.55,
  });
  screen.material = new THREE.MeshBasicMaterial({ map: menu });
  return model;
}
