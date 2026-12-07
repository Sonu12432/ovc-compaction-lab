CXX      ?= g++
CXXFLAGS ?= -O2 -std=c++17 -Wall -Wextra -pedantic
BIN      := build/ovc_engine
TESTBIN  := build/ovc_tests
HDRS     := $(wildcard src/*.hpp)

all: $(BIN)

$(BIN): src/main.cpp $(HDRS)
	@mkdir -p build
	$(CXX) $(CXXFLAGS) -o $@ src/main.cpp

$(TESTBIN): tests/test_main.cpp $(HDRS)
	@mkdir -p build
	$(CXX) $(CXXFLAGS) -Isrc -o $@ tests/test_main.cpp

test: $(TESTBIN)
	./$(TESTBIN)

clean:
	rm -rf build

.PHONY: all test clean
