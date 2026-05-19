import html2canvas from 'html2canvas'

export async function getModelImageDataUrl() {
  const element = document.querySelector('.react-flow__renderer')
  
  if (!element) {
    console.warn('Canvas element not found for export')
    return null
  }
  
  try {
    const canvas = await html2canvas(element, {
      backgroundColor: '#ffffff',
      scale: 2,
      useCORS: true,
      allowTaint: true,
    })
    
    return canvas.toDataURL('image/png')
  } catch (error) {
    console.error('Failed to capture canvas:', error)
    return null
  }
}
