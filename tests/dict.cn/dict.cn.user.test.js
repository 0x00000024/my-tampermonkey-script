'use strict';

const {describeStylesheetScript} =
    require('../helpers/stylesheet-script-cases');

describeStylesheetScript({
  site: 'dict.cn',
  scriptName: 'Dict.cn',
  pageUrl: 'https://dict.cn/hello',
});
