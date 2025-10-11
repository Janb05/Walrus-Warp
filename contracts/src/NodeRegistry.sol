// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract NodeRegistry {
    string[] public nodeUrls;
    mapping(string => bool) private isRegistered;

    function registerNode(string memory url) public {
        require(!isRegistered[url], "Node is already registered.");
        nodeUrls.push(url);
        isRegistered[url] = true;
    }

    function getActiveNodes() public view returns (string[] memory) {
        return nodeUrls;
    }
}