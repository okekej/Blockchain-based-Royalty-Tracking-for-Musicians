# 🎵 Blockchain-based Royalty Tracking for Musicians

Welcome to a decentralized solution for ensuring musicians get fair and transparent royalty payouts from streaming platforms using the Stacks blockchain and Clarity smart contracts.

## ✨ Features

🔄 **Automated Royalty Distribution**: Smart contracts calculate and distribute royalties based on verified stream counts.  
📊 **Transparent Stream Tracking**: Immutable record of streams for each song, accessible to artists and platforms.  
💸 **Direct Payouts**: Musicians receive payments directly to their wallets, minimizing intermediary fees.  
🔍 **Auditability**: Publicly verifiable stream and payment data for trust and accountability.  
🛡️ **Dispute Resolution**: Mechanisms to handle disputes over stream counts or royalty splits.  
📝 **Song Ownership Registration**: Artists register songs to prove ownership and set royalty splits.  
🔐 **Secure Access Control**: Only authorized parties (artists, platforms, collaborators) interact with relevant contracts.

## 🛠 How It Works

### For Musicians
1. **Register a Song**:  
   - Generate a unique hash of your song (e.g., SHA-256 of the audio file).  
   - Call the `song-registry` contract to register the song with its hash, title, artist details, and royalty split percentages for collaborators.  
2. **Track Streams**:  
   - Streaming platforms report streams via the `stream-tracker` contract, which logs stream counts immutably.  
3. **Receive Royalties**:  
   - The `royalty-distribution` contract calculates payouts based on stream counts and predefined splits, then transfers funds to artist wallets.  

### For Streaming Platforms
1. **Report Streams**:  
   - Use the `stream-tracker` contract to submit verified stream counts for registered songs.  
2. **Fund Royalties**:  
   - Deposit funds into the `royalty-escrow` contract, which holds payments until distribution.  

### For Verifiers/Auditors
1. **Verify Streams**:  
   - Query the `stream-tracker` contract to check stream counts for any song.  
2. **Audit Payments**:  
   - Use the `royalty-distribution` contract to verify payout amounts and recipients.  
