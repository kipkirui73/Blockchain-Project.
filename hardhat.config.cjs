require("@nomicfoundation/hardhat-ethers");
require("@nomicfoundation/hardhat-chai-matchers");

module.exports = {
  solidity: "0.8.28",
  paths: {
    sources: "./smartcontract",
    tests: "./test",
    cache: "./cache",
    artifacts: "./artifacts",
  },
};
