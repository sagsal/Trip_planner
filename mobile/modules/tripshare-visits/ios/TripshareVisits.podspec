Pod::Spec.new do |s|
  s.name           = 'TripshareVisits'
  s.version        = '1.0.0'
  s.summary        = 'iPhone visit detection for tripshare'
  s.description    = 'Records the places the iPhone itself detects you visiting (CLVisit), even while the app is closed.'
  s.author         = 'tripshare'
  s.homepage       = 'https://tripshare.org'
  s.license        = { :type => 'MIT' }
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES', 'SWIFT_COMPILATION_MODE' => 'wholemodule' }
  s.source_files = '**/*.{h,m,swift}'
end
