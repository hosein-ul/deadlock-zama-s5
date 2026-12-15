import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;

  const deployed = await deploy("Deadlock", {
    from: deployer,
    args: [],
    log: true,
  });

  console.log(`Deadlock contract deployed at: ${deployed.address}`);
};

export default func;
func.id = "deploy_deadlock";
func.tags = ["Deadlock"];
