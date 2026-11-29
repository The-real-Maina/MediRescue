const sharp = require('sharp');
const path = require('path');

const SRC = path.join(__dirname, '..', 'client', 'public', 'pwa-512x512.png');
const OUT = path.join(__dirname, 'assets', 'images');
const SIZE = 1024;

// Puts the logo in the middle of a SIZE x SIZE canvas
async function onCanvas(logoSize, alpha, file) {
  const logo = await sharp(SRC).resize(logoSize, logoSize).toBuffer();
  await sharp({
    create: { width: SIZE, height: SIZE, channels: 4, background: { r: 0, g: 0, b: 0, alpha } },
  })
    .composite([{ input: logo, gravity: 'center' }])
    .png()
    .toFile(path.join(OUT, file));
}

(async () => {
  // Main icon
  await sharp(SRC).resize(SIZE, SIZE).png().toFile(path.join(OUT, 'icon.png'));
  // Android adaptive icon: logo kept inside the safe zone so it is not cropped
  await onCanvas(660, 0, 'android-icon-foreground.png');
  // Splash screen logo
  await onCanvas(600, 1, 'splash-icon.png');
  console.log('Icons created');
})();