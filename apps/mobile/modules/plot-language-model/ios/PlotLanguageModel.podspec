Pod::Spec.new do |s|
  s.name           = 'PlotLanguageModel'
  s.version        = '1.0.0'
  s.summary        = 'Asks the on-device language model to fill in a form.'
  s.description    = 'Asks the language model that ships with iOS (Apple Intelligence) to fill in a fixed form from one sentence, on the device. Used by Decide to read a typed request.'
  s.license        = { :type => 'UNLICENSED' }
  s.author         = 'Plot'
  s.homepage       = 'https://theplot.tv'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/savblack/PLOT.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # The model's framework only exists from iOS 26. Weak, so the app still
  # launches on the older systems it supports; StructuredAnswer.swift checks
  # the version before touching it.
  s.weak_frameworks = 'FoundationModels'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
