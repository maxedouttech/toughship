import {PrintError, validateZpl} from './printer.mjs';
import {decodeLabelPng} from './ups-label-raster.mjs';

const invalidImage = () => new PrintError('EASYPOST_TEST_LABEL_IMAGE_INVALID', 'EasyPost did not provide a usable test label for 4 × 6 stock. Try another test service.', {status: 502});
const STOCK_RATIOS = new Map([['4x6', 4 / 6], ['4x7', 4 / 7]]);

function decodeTestLabel(input, labelSize) {
  const ratio = STOCK_RATIOS.get(labelSize);
  if (ratio === undefined) throw invalidImage();
  let image;
  try {
    image = decodeLabelPng(input, {
      checkSize(width, height) {
        const shortSide = Math.min(width, height), longSide = Math.max(width, height);
        if (shortSide < 200 || shortSide > 1500 || longSide > 2250 || Math.abs(shortSide / longSide - ratio) > 0.04) throw invalidImage();
      },
      ink(red, green, blue, alpha) {
        const gray = (299 * red + 587 * green + 114 * blue) / 1000;
        return (gray * alpha + 255 * (255 - alpha)) / 255 < 128 ? 1 : 0;
      },
    });
  } catch {
    throw invalidImage();
  }
  if (!image.pixels.includes(1)) throw invalidImage();
  return image;
}

export function validateEasyPostTestLabelPng(input, {labelSize = '4x6'} = {}) {
  decodeTestLabel(input, labelSize);
}

// Fit the entire provider image under a permanent test-only banner. This is a
// sample print, so unlike paid postage it may be scaled to fit the warning.
export function easyPostTestPngToZpl(input, {dpi, labelSize = '4x6'} = {}) {
  if (![203, 300].includes(dpi)) throw new PrintError('INVALID_DPI', 'Choose the Zebra printer’s confirmed 203 or 300 dpi resolution.');
  const image = decodeTestLabel(input, labelSize), rotated = image.width > image.height;
  const sourceWidth = rotated ? image.height : image.width;
  const sourceHeight = rotated ? image.width : image.height;
  const dot = inches => Math.round(inches * dpi);
  const width = dot(4), height = dot(6), margin = dot(0.12), top = dot(0.60);
  const scale = Math.min((width - 2 * margin) / sourceWidth, (height - top - margin) / sourceHeight);
  const imageWidth = Math.floor(sourceWidth * scale), imageHeight = Math.floor(sourceHeight * scale);
  const left = Math.floor((width - imageWidth) / 2), rowBytes = Math.ceil(imageWidth / 8);
  const bitmap = Buffer.alloc(rowBytes * imageHeight);
  for (let y = 0; y < imageHeight; y++) {
    const sourceY = Math.min(sourceHeight - 1, Math.floor((y + 0.5) * sourceHeight / imageHeight));
    for (let x = 0; x < imageWidth; x++) {
      const sourceX = Math.min(sourceWidth - 1, Math.floor((x + 0.5) * sourceWidth / imageWidth));
      const index = rotated ? (image.height - 1 - sourceX) * image.width + sourceY : sourceY * image.width + sourceX;
      if (image.pixels[index]) bitmap[y * rowBytes + (x >> 3)] |= 128 >> (x & 7);
    }
  }
  if (!bitmap.some(Boolean)) throw invalidImage();

  // Split graphic data at row boundaries below Zebra's 99,999-byte field limit.
  const bands = [], rowsPerBand = Math.floor(99999 / rowBytes);
  for (let y = 0; y < imageHeight; y += rowsPerBand) {
    const band = bitmap.subarray(y * rowBytes, (y + rowsPerBand) * rowBytes);
    bands.push(`^FO${left},${top + y}^GFA,${band.length},${band.length},${rowBytes},${band.toString('hex').toUpperCase()}^FS`);
  }
  const bannerWidth = width - 2 * margin;
  const commands = [
    '^XA', `^PW${width}`, `^LL${height}`, '^LH0,0',
    `^FO${margin},${dot(0.12)}^A0N,${dot(0.23)},${dot(0.14)}^FB${bannerWidth},1,0,C,0^FDTEST ONLY - NOT POSTAGE^FS`,
    `^FO${margin},${dot(0.38)}^A0N,${dot(0.13)},${dot(0.095)}^FB${bannerWidth},1,0,C,0^FDEASYPOST SAMPLE - DO NOT SHIP^FS`,
    `^FO${margin},${dot(0.55)}^GB${bannerWidth},${dot(0.015)},${dot(0.015)}^FS`,
    ...bands, '^PQ1', '^XZ',
  ];
  const dataBase64 = Buffer.from(commands.join('\n'), 'ascii').toString('base64');
  validateZpl(dataBase64);
  return dataBase64;
}
