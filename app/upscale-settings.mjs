// The installed photographic realesrgan-x4plus network has a fixed 4× native output.
// Passing -s 2 to its NCNN tiler does not change the network; it produces cut/misaligned tiles.
export function upscalePlan(value){
  const scale=value===2?2:4;
  return {scale,nativeScale:4,resizeFilter:scale===2?'scale=iw/2:ih/2:flags=lanczos':null};
}
