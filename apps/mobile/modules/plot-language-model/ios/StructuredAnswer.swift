import Foundation
#if canImport(FoundationModels)
import FoundationModels
#endif

// The on-device language model (Apple Intelligence), asked to fill in a form.
//
// This file knows nothing about Decide. The form, the instructions and what is
// done with the answer all live in packages/core/pickerFromText.js; this only
// carries them to the model and carries the JSON back. It imports no Expo
// code, so it also compiles for the Mac: scripts/decide-from-text/try.mjs runs
// this exact file against a Mac's on-device model to try sentences.
//
// Nothing here uses the network. The model runs on the phone.

/// One field of the form: a single choice, several choices, a whole number or
/// yes/no. Mirrors PickerTextField in packages/core/pickerFromText.js.
struct StructuredField {
  let name: String
  let description: String
  let kind: String
  let choices: [String]
  let min: Int?
  let max: Int?

  init?(_ raw: [String: Any]) {
    guard let name = raw["name"] as? String, !name.isEmpty,
          let kind = raw["kind"] as? String else { return nil }
    self.name = name
    self.kind = kind
    self.description = raw["description"] as? String ?? ""
    self.choices = raw["choices"] as? [String] ?? []
    self.min = (raw["min"] as? NSNumber)?.intValue
    self.max = (raw["max"] as? NSNumber)?.intValue
  }
}

enum StructuredAnswerError: Error {
  /// The system has no on-device model, or it is switched off or not ready.
  case unavailable
  /// A field was missing its name or kind, or a choice field had no choices.
  case badForm
}

enum StructuredAnswer {
  /// Why the model can or cannot be used right now. One of: "available",
  /// "notEligible" (this phone cannot run it), "notEnabled" (Apple
  /// Intelligence is off in Settings), "notReady" (still downloading),
  /// "unsupported" (iOS older than 26, or a language the model does not speak).
  static func status() -> String {
    #if canImport(FoundationModels)
    if #available(iOS 26.0, macOS 26.0, *) {
      let model = SystemLanguageModel.default
      switch model.availability {
      case .available:
        return model.supportsLocale() ? "available" : "unsupported"
      case .unavailable(.deviceNotEligible):
        return "notEligible"
      case .unavailable(.appleIntelligenceNotEnabled):
        return "notEnabled"
      case .unavailable(.modelNotReady):
        return "notReady"
      case .unavailable:
        return "unsupported"
      }
    }
    #endif
    return "unsupported"
  }

  /// The model's answer to `prompt` as a JSON object with exactly the given
  /// fields. Throws when the model is unavailable, refuses, or fails.
  static func answer(instructions: String, prompt: String, fields rawFields: [[String: Any]]) async throws -> String {
    #if canImport(FoundationModels)
    if #available(iOS 26.0, macOS 26.0, *) {
      guard SystemLanguageModel.default.availability == .available else {
        throw StructuredAnswerError.unavailable
      }
      let fields = rawFields.compactMap(StructuredField.init)
      guard !fields.isEmpty, fields.count == rawFields.count else { throw StructuredAnswerError.badForm }

      var properties: [DynamicGenerationSchema.Property] = []
      for field in fields {
        properties.append(DynamicGenerationSchema.Property(
          name: field.name,
          description: field.description,
          schema: try schema(for: field)
        ))
      }
      let root = DynamicGenerationSchema(name: "Form", properties: properties)
      let schema = try GenerationSchema(root: root, dependencies: [])

      // A new session each time: one sentence in, one form out, no memory of
      // the last request. Greedy sampling so the same sentence reads the same
      // way twice.
      let session = LanguageModelSession(instructions: instructions)
      let response = try await session.respond(
        to: prompt,
        schema: schema,
        includeSchemaInPrompt: true,
        options: Self.greedyOptions()
      )
      return response.content.jsonString
    }
    #endif
    throw StructuredAnswerError.unavailable
  }

  #if canImport(FoundationModels)
  // Greedy sampling, so the same sentence reads the same way twice. Apple
  // renamed this argument between SDKs: the iOS 26.5 SDK (Xcode 26.5, the one
  // EAS builds with) calls it `sampling:`, the iOS 27 SDK (Swift 6.4) calls it
  // `samplingMode:`. The compiler version tells them apart.
  @available(iOS 26.0, macOS 26.0, *)
  private static func greedyOptions() -> GenerationOptions {
    #if compiler(>=6.4)
    return GenerationOptions(samplingMode: .greedy)
    #else
    return GenerationOptions(sampling: .greedy)
    #endif
  }
  #endif

  #if canImport(FoundationModels)
  @available(iOS 26.0, macOS 26.0, *)
  private static func schema(for field: StructuredField) throws -> DynamicGenerationSchema {
    switch field.kind {
    case "choice":
      guard !field.choices.isEmpty else { throw StructuredAnswerError.badForm }
      return DynamicGenerationSchema(name: field.name, anyOf: field.choices)
    case "choices":
      guard !field.choices.isEmpty else { throw StructuredAnswerError.badForm }
      return DynamicGenerationSchema(
        arrayOf: DynamicGenerationSchema(name: field.name, anyOf: field.choices),
        minimumElements: 0,
        maximumElements: field.max
      )
    case "int":
      let low = field.min ?? 0
      let high = Swift.max(low, field.max ?? Int(Int32.max))
      return DynamicGenerationSchema(type: Int.self, guides: [.range(low...high)])
    case "bool":
      return DynamicGenerationSchema(type: Bool.self)
    default:
      throw StructuredAnswerError.badForm
    }
  }
  #endif
}
