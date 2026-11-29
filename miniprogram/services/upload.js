const { uploadImage } = require('../utils/request');

module.exports = {
  upload(filePath) {
    return uploadImage(filePath);
  },
};
