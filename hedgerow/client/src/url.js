// Address of a file in public/, marked with its content hash (vite.config.js): the server lets browsers keep those for good.
/* global __VERSIONS__ */
const versions = __VERSIONS__;
export const fileUrl = (path) => `${import.meta.env.BASE_URL}${path}${versions[path] ? `?v=${versions[path]}` : ''}`;
