// Finds the main objects of a picture with macOS's own subject cut-out (Vision, macOS 14 or newer): fast, light, nothing to
// download. Usage: cutout-mac <picture> <mask.png>. The mask is grey, at the picture's size, white where the objects are.
// Built by setup.sh, used by src/ai/matting.service.ts. Exit code 3: no object found.
import CoreImage
import Foundation
import Vision

let args = CommandLine.arguments
guard args.count == 3 else { exit(2) }
do {
  let handler = VNImageRequestHandler(url: URL(fileURLWithPath: args[1])), request = VNGenerateForegroundInstanceMaskRequest()
  try handler.perform([request])
  guard let found = request.results?.first, !found.allInstances.isEmpty else { exit(3) }
  let mask = CIImage(cvPixelBuffer: try found.generateScaledMaskForImage(forInstances: found.allInstances, from: handler))
  try CIContext(options: [.workingColorSpace: NSNull()]).writePNGRepresentation(of: mask, to: URL(fileURLWithPath: args[2]), format: .L8, colorSpace: CGColorSpace(name: CGColorSpace.linearGray)!)
} catch {
  FileHandle.standardError.write("\(error)".data(using: .utf8)!); exit(1)
}
