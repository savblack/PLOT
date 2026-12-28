Pod::Spec.new do |s|
  s.name           = 'PlotAlert'
  s.version        = '1.0.0'
  s.summary        = 'Shows the system alert in the Plot tint.'
  s.description    = 'Shows the system alert with the Plot tint on its main button, which React Native cannot set.'
  s.license        = { :type => 'UNLICENSED' }
  s.author         = 'Plot'
  s.homepage       = 'https://theplot.tv'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/savblack/PLOT.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
