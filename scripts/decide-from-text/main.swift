import Foundation

// Runs StructuredAnswer.swift (the same file the iPhone app ships) on this Mac,
// against the Mac's own on-device model. Reads {"instructions", "fields",
// "prompts"} as JSON on stdin and prints one JSON line per prompt:
// {"prompt", "answer"} or {"prompt", "error"}. Driven by try.mjs.

let input = FileHandle.standardInput.readDataToEndOfFile()
guard let job = try? JSONSerialization.jsonObject(with: input) as? [String: Any],
      let instructions = job["instructions"] as? String,
      let fields = job["fields"] as? [[String: Any]],
      let prompts = job["prompts"] as? [String] else {
  FileHandle.standardError.write(Data("Could not read the job on stdin.\n".utf8))
  exit(2)
}

let status = StructuredAnswer.status()
FileHandle.standardError.write(Data("model status: \(status)\n".utf8))
guard status == "available" else { exit(3) }

func emit(_ line: [String: Any]) {
  if let data = try? JSONSerialization.data(withJSONObject: line, options: [.sortedKeys]) {
    print(String(decoding: data, as: UTF8.self))
  }
}

for prompt in prompts {
  let started = Date()
  do {
    let answer = try await StructuredAnswer.answer(instructions: instructions, prompt: prompt, fields: fields)
    emit(["prompt": prompt, "answer": answer, "seconds": Date().timeIntervalSince(started)])
  } catch {
    emit(["prompt": prompt, "error": String(describing: error), "seconds": Date().timeIntervalSince(started)])
  }
}
