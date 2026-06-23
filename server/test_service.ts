import "dotenv/config";
import { pcapService } from "./src/services/pcap.service";

async function test() {
  try {
    console.log("Testing pcapService...");
    const metadata = {
      kabupaten: "Test Kab",
      perangkat: "Test Perangkat",
      instansi: "Test Instansi",
      latitude: 0,
      longitude: 0,
      threshold: 0.5
    };
    
    // Pass dummy pcap path
    await pcapService.processPcapFile("E:\\LastP\\server\\uploads\\dummy.pcap", metadata);
    console.log("Success!");
  } catch (err) {
    console.error("CATCHED ERROR:", err);
  }
}

test();
