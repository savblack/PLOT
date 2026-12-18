import ExpoModulesCore

// Bridges StructuredAnswer.swift to the app. Two calls: is the on-device
// model usable, and fill in this form from this sentence. The caller is
// apps/mobile/lib/decideFromText.ts.
public class PlotLanguageModelModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PlotLanguageModel")

    AsyncFunction("getStatus") { () -> String in
      StructuredAnswer.status()
    }

    AsyncFunction("fillForm") { (instructions: String, prompt: String, fields: [[String: Any]], promise: Promise) in
      Task {
        do {
          promise.resolve(try await StructuredAnswer.answer(instructions: instructions, prompt: prompt, fields: fields))
        } catch StructuredAnswerError.unavailable {
          promise.reject("ERR_MODEL_UNAVAILABLE", "The on-device model is not available.")
        } catch StructuredAnswerError.badForm {
          promise.reject("ERR_BAD_FORM", "The form could not be read.")
        } catch {
          // Never the model's own message: it can quote the sentence back.
          promise.reject("ERR_MODEL_FAILED", "The on-device model could not answer.")
        }
      }
    }
  }
}
