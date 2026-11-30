const supportedTypes = ['image/jpeg', 'image/png', 'image/webp']
const maxSize = 10 * 1024 * 1024

export async function prepareRecipePhoto(file: File, resize = false): Promise<File> {
  if (!resize && file.size > 0 && supportedTypes.includes(file.type) && file.size <= maxSize) return file

  // Some cameras return HEIC or a file larger than the upload limit. Decode
  // using the device's image support and export a JPEG for the existing API.
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('Empty photo')
    const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d', { alpha: false })
    if (!context) throw new Error('Photo conversion is unavailable')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', .88))
    if (!jpeg || jpeg.type !== 'image/jpeg' || jpeg.size > maxSize) throw new Error('Could not convert the photo')
    return new File([jpeg], 'recipe-photo.jpg', { type: 'image/jpeg' })
  } finally {
    URL.revokeObjectURL(url)
  }
}
