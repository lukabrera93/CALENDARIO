'use strict';

const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('districalDesktop', {
  isDesktop: true,
  platform: process.platform,
});
