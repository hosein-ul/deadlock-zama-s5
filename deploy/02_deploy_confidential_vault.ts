import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;

  const deployed = await deploy("DeadlockConfidentialVault", {
    from: deployer,
    log: true,
  });

  console.log(`DeadlockConfidentialVault (ERC-7984) deployed at: ${deployed.address}`);
};

export default func;
func.id = "deploy_deadlock_confidential_vault";
func.tags = ["DeadlockConfidentialVault"];
