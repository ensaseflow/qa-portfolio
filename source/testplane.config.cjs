module.exports = {
  baseUrl: `http://127.0.0.1:${process.env.QA_PORT || 4178}`,
  gridUrl: process.env.QA_GRID_URL,
  headless: true,
  retry: 0,
  waitTimeout: 2500,
  sessionsPerBrowser: 1,
  testsPerSession: 1,
  system: { mochaOpts: { timeout: 20000 } },
  browsers: {
    'chrome-mobile-viewport': {
      desiredCapabilities: {
        browserName: 'chrome',
        'goog:chromeOptions': {
          binary: process.env.QA_CHROME_BINARY,
          args: ['--headless=new', '--disable-gpu'],
          mobileEmulation: { deviceMetrics: { width: 390, height: 844, pixelRatio: 1, mobile: true, touch: true } }
        }
      }
    }
  }
};
