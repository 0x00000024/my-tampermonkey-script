'use strict';

const {describeStylesheetScript} =
    require('../helpers/stylesheet-script-cases');

describeStylesheetScript({
  site: 'google',
  scriptName: 'Google',
  pageUrl: 'https://www.google.com/search?q=tampermonkey',
});
