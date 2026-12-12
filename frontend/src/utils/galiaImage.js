import { BarcodeFormat, BinaryBitmap, ChecksumException, DecodeHintType, FormatException, HybridBinarizer, MultiFormatReader, NotFoundException, RGBLuminanceSource } from '@zxing/library'

export async function readGaliaImage(file) {
  if (!file.type.startsWith('image/') || file.size > 20 * 1024 * 1024) {
    throw new Error('Choisissez une image de 20 Mo maximum.')
  }
  const image = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 2000 / Math.max(image.width, image.height))
    const width = Math.max(1, Math.round(image.width * scale))
    const height = Math.max(1, Math.round(image.height * scale))
    const reader = new MultiFormatReader()
    reader.setHints(new Map([
      [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.CODE_128, BarcodeFormat.CODE_39, BarcodeFormat.ITF]],
      [DecodeHintType.TRY_HARDER, true],
    ]))
    const codes = new Set()
    for (let rotation = 0; rotation < 4; rotation++) {
      const canvas = document.createElement('canvas')
      canvas.width = rotation % 2 ? height : width
      canvas.height = rotation % 2 ? width : height
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) throw new Error('La lecture de l’image n’est pas disponible sur cet appareil.')
      context.translate(canvas.width / 2, canvas.height / 2)
      context.rotate(rotation * Math.PI / 2)
      context.drawImage(image, -width / 2, -height / 2, width, height)
      const columns = [[0, 1], [0, 0.6], [0.4, 0.6]]
      for (const [left, fraction] of columns) {
        for (let row = 0; row < 9; row++) {
          const x = Math.floor(canvas.width * left)
          const y = Math.floor(canvas.height * row / 10)
          const cropWidth = Math.max(1, Math.min(canvas.width - x, Math.floor(canvas.width * fraction)))
          const cropHeight = Math.max(1, Math.min(canvas.height - y, Math.ceil(canvas.height * 0.2)))
          const pixels = context.getImageData(x, y, cropWidth, cropHeight).data
          const luminance = new Uint8ClampedArray(cropWidth * cropHeight)
          for (let index = 0; index < luminance.length; index++) {
            const offset = index * 4
            luminance[index] = (pixels[offset] + 2 * pixels[offset + 1] + pixels[offset + 2]) / 4
          }
          try {
            const bitmap = new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(luminance, cropWidth, cropHeight)))
            codes.add(reader.decodeWithState(bitmap).getText())
          } catch (error) {
            if (!(error instanceof NotFoundException || error instanceof ChecksumException || error instanceof FormatException)) throw error
          }
        }
      }
      await new Promise(resolve => setTimeout(resolve, 0))
    }
    return [...codes]
  } finally {
    image.close()
  }
}